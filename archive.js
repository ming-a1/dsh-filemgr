/**
 * Pure-Node archive helpers for the workspace file manager.
 *
 * Supports reading, creating, and extracting ZIP and TAR / TAR.GZ archives.
 * Every failure is an Error with a stable `code` starting with `archive-`.
 */
import {
  deflateRaw,
  gunzip,
  gzip,
  inflateRaw,
} from 'node:zlib'

export const ARCHIVE_LIMITS = {
  maxArchiveBytes: 128 * 1024 * 1024,
  maxExtractBytes: 512 * 1024 * 1024,
  maxCreateBytes: 256 * 1024 * 1024,
  maxEntries: 20000,
}

export function archiveError(code, message) {
  const error = new Error(message)
  error.name = 'ArchiveError'
  error.code = code
  return error
}

function throwIfAborted(signal) {
  if (signal && signal.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new Error('The operation was aborted.')
  }
}

function zlibAsync(fn, buffer, options) {
  return new Promise((resolve, reject) => {
    fn(buffer, options, (error, result) => {
      if (error) reject(error)
      else resolve(result)
    })
  })
}

function safeZipNumber(value, label) {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw archiveError('archive-too-large', `The ZIP archive has an out-of-range ${label}.`)
  }
  return Number(value)
}

/** Detect the archive format from its filename, then from its leading bytes. */
export function detectArchiveFormat(filename, buffer) {
  const lower = typeof filename === 'string' ? filename.toLowerCase() : ''
  if (lower.endsWith('.zip')) return 'zip'
  if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) return 'tar.gz'
  if (lower.endsWith('.tar')) return 'tar'
  if (buffer && buffer.length >= 4) {
    if (buffer[0] === 0x50 && buffer[1] === 0x4b
      && (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07)) return 'zip'
    if (buffer[0] === 0x1f && buffer[1] === 0x8b) return 'tar.gz'
    if (buffer.length >= 263 && buffer.subarray(257, 262).toString('latin1') === 'ustar') return 'tar'
  }
  return null
}

/** Normalize one archive entry name to a safe workspace-relative path; throw when unsafe. */
export function safeEntryName(rawName) {
  if (typeof rawName !== 'string') {
    throw archiveError('archive-unsafe-path', 'Archive entry name is not a string.')
  }
  if (rawName.includes('\0')) {
    throw archiveError('archive-unsafe-path', 'Archive entry name contains a NUL byte.')
  }
  const unified = rawName.replace(/\\/g, '/')
  if (unified.startsWith('/') || /^[A-Za-z]:/.test(unified)) {
    throw archiveError('archive-unsafe-path', `Archive entry "${rawName}" is an absolute path.`)
  }
  const parts = []
  for (const part of unified.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      throw archiveError('archive-unsafe-path', `Archive entry "${rawName}" escapes the destination.`)
    }
    parts.push(part)
  }
  return parts.join('/')
}

// --- CRC32 ---------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1)
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer) {
  let c = 0xFFFFFFFF
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xFF] ^ (c >>> 8)
  }
  return (c ^ 0xFFFFFFFF) >>> 0
}

function dosDateTime(date) {
  const d = date instanceof Date ? date : new Date()
  const year = Math.min(2107, Math.max(1980, d.getFullYear()))
  const dosTime = ((d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2)) & 0xFFFF
  const dosDate = (((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF
  return { dosTime, dosDate }
}

// --- ZIP reading ---------------------------------------------------------

function findZipEocd(buffer) {
  const minimum = Math.max(0, buffer.length - 65557)
  for (let i = buffer.length - 22; i >= minimum; i -= 1) {
    if (buffer.readUInt32LE(i) !== 0x06054b50) continue
    const commentLength = buffer.readUInt16LE(i + 20)
    if (i + 22 + commentLength === buffer.length) return i
  }
  for (let i = buffer.length - 22; i >= minimum; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) return i
  }
  return -1
}

function decodeZipName(nameBuffer, flags) {
  const utf8 = nameBuffer.toString('utf8')
  if ((flags & 0x0800) !== 0) return utf8
  return utf8.includes('\uFFFD') ? nameBuffer.toString('latin1') : utf8
}

function parseZip64Extra(extra, needUncompressed, needCompressed, needOffset) {
  let p = 0
  while (p + 4 <= extra.length) {
    const id = extra.readUInt16LE(p)
    const size = extra.readUInt16LE(p + 2)
    const start = p + 4
    if (start + size > extra.length) break
    if (id === 0x0001) {
      let q = start
      const result = {}
      if (needUncompressed && q + 8 <= start + size) {
        result.uncompressedSize = safeZipNumber(extra.readBigUInt64LE(q), 'uncompressed size')
        q += 8
      }
      if (needCompressed && q + 8 <= start + size) {
        result.compressedSize = safeZipNumber(extra.readBigUInt64LE(q), 'compressed size')
        q += 8
      }
      if (needOffset && q + 8 <= start + size) {
        result.localOffset = safeZipNumber(extra.readBigUInt64LE(q), 'local header offset')
      }
      return result
    }
    p = start + size
  }
  return {}
}

function parseZip(buffer, signal) {
  if (buffer.length < 22) throw archiveError('archive-corrupt', 'The ZIP archive is truncated.')
  const eocd = findZipEocd(buffer)
  if (eocd < 0) throw archiveError('archive-corrupt', 'The file is not a valid ZIP archive.')
  let totalEntries = buffer.readUInt16LE(eocd + 10)
  let cdSize = buffer.readUInt32LE(eocd + 12)
  let cdOffset = buffer.readUInt32LE(eocd + 16)

  if (totalEntries === 0xFFFF || cdSize === 0xFFFFFFFF || cdOffset === 0xFFFFFFFF) {
    const locator = eocd - 20
    if (locator >= 0 && buffer.readUInt32LE(locator) === 0x07064b50) {
      const zip64Offset = safeZipNumber(buffer.readBigUInt64LE(locator + 8), 'ZIP64 record offset')
      if (zip64Offset + 56 <= buffer.length && buffer.readUInt32LE(zip64Offset) === 0x06064b50) {
        totalEntries = safeZipNumber(buffer.readBigUInt64LE(zip64Offset + 32), 'entry count')
        cdSize = safeZipNumber(buffer.readBigUInt64LE(zip64Offset + 40), 'directory size')
        cdOffset = safeZipNumber(buffer.readBigUInt64LE(zip64Offset + 48), 'directory offset')
      }
    }
  }
  if (!Number.isSafeInteger(totalEntries) || !Number.isSafeInteger(cdSize) || !Number.isSafeInteger(cdOffset)) {
    throw archiveError('archive-corrupt', 'The ZIP archive has invalid directory values.')
  }
  if (totalEntries > ARCHIVE_LIMITS.maxEntries) {
    throw archiveError('archive-too-large', `The archive has more than ${ARCHIVE_LIMITS.maxEntries} entries.`)
  }
  if (cdOffset + cdSize > buffer.length || cdOffset < 0) {
    throw archiveError('archive-corrupt', 'The ZIP central directory is out of bounds.')
  }

  const entries = []
  let p = cdOffset
  for (let i = 0; i < totalEntries; i += 1) {
    throwIfAborted(signal)
    if (p + 46 > buffer.length || buffer.readUInt32LE(p) !== 0x02014b50) {
      throw archiveError('archive-corrupt', 'The ZIP central directory is damaged.')
    }
    const flags = buffer.readUInt16LE(p + 8)
    const method = buffer.readUInt16LE(p + 10)
    const crc = buffer.readUInt32LE(p + 16)
    let compressedSize = buffer.readUInt32LE(p + 20)
    let size = buffer.readUInt32LE(p + 24)
    const nameLength = buffer.readUInt16LE(p + 28)
    const extraLength = buffer.readUInt16LE(p + 30)
    const commentLength = buffer.readUInt16LE(p + 32)
    const externalAttrs = buffer.readUInt32LE(p + 38)
    let localOffset = buffer.readUInt32LE(p + 42)
    const nameStart = p + 46
    const nameEnd = nameStart + nameLength
    const extraEnd = nameEnd + extraLength
    if (extraEnd + commentLength > buffer.length) {
      throw archiveError('archive-corrupt', 'A ZIP directory entry is out of bounds.')
    }
    const rawName = decodeZipName(buffer.subarray(nameStart, nameEnd), flags)
    const extra = buffer.subarray(nameEnd, extraEnd)
    if (compressedSize === 0xFFFFFFFF || size === 0xFFFFFFFF || localOffset === 0xFFFFFFFF) {
      const zip64 = parseZip64Extra(
        extra,
        size === 0xFFFFFFFF,
        compressedSize === 0xFFFFFFFF,
        localOffset === 0xFFFFFFFF,
      )
      if (zip64.uncompressedSize !== undefined) size = zip64.uncompressedSize
      if (zip64.compressedSize !== undefined) compressedSize = zip64.compressedSize
      if (zip64.localOffset !== undefined) localOffset = zip64.localOffset
    }
    const unixMode = (externalAttrs >>> 16) & 0xFFFF
    const fileType = unixMode & 0xF000
    let type = 'file'
    if (rawName.endsWith('/')) type = 'directory'
    else if (fileType === 0xA000) type = 'symlink'
    else if (fileType !== 0 && fileType !== 0x8000) type = 'other'
    entries.push({
      name: rawName,
      type,
      size,
      compressedSize,
      method,
      flags,
      crc,
      localOffset,
      mode: unixMode & 0o777,
    })
    p = extraEnd + commentLength
  }
  return entries
}

async function readZipEntry(buffer, entry, maxOutputLength, signal) {
  throwIfAborted(signal)
  if ((entry.flags & 1) !== 0) {
    throw archiveError('archive-encrypted', `Archive entry "${entry.name}" is encrypted.`)
  }
  const local = entry.localOffset
  if (local < 0 || local + 30 > buffer.length || buffer.readUInt32LE(local) !== 0x04034b50) {
    throw archiveError('archive-corrupt', `The local header of "${entry.name}" is damaged.`)
  }
  const nameLength = buffer.readUInt16LE(local + 26)
  const extraLength = buffer.readUInt16LE(local + 28)
  const dataStart = local + 30 + nameLength + extraLength
  const dataEnd = dataStart + entry.compressedSize
  if (dataEnd > buffer.length) {
    throw archiveError('archive-corrupt', `The data of "${entry.name}" is out of bounds.`)
  }
  const raw = buffer.subarray(dataStart, dataEnd)
  let data
  if (entry.method === 0) {
    if (raw.length > maxOutputLength) {
      throw archiveError('archive-too-large', `Archive entry "${entry.name}" exceeds the extraction limit.`)
    }
    data = Buffer.from(raw)
  } else if (entry.method === 8) {
    try {
      data = await zlibAsync(inflateRaw, raw, { maxOutputLength })
    } catch (error) {
      if (error && error.name === 'AbortError') throw error
      if (error && (error.code === 'ERR_BUFFER_TOO_LARGE' || error.code === 'ERR_OUT_OF_RANGE')) {
        throw archiveError('archive-too-large', `Archive entry "${entry.name}" exceeds the extraction limit.`)
      }
      throw archiveError('archive-corrupt', `Cannot decompress "${entry.name}": ${error instanceof Error ? error.message : String(error)}`)
    }
  } else {
    throw archiveError('archive-unsupported', `Unsupported ZIP compression method ${entry.method} for "${entry.name}".`)
  }
  throwIfAborted(signal)
  if (data.length !== entry.size) {
    throw archiveError('archive-corrupt', `Size mismatch for "${entry.name}".`)
  }
  if (crc32(data) !== entry.crc) {
    throw archiveError('archive-corrupt', `Checksum mismatch for "${entry.name}".`)
  }
  return data
}

// --- TAR reading ---------------------------------------------------------

function tarString(buffer, offset, length) {
  let end = offset
  const limit = offset + length
  while (end < limit && buffer[end] !== 0) end += 1
  return buffer.subarray(offset, end).toString('utf8')
}

function parseTarNumber(buffer, offset, length) {
  const first = buffer[offset]
  if ((first & 0x80) !== 0) {
    // GNU base-256 number.
    let value = 0
    for (let i = 1; i < length; i += 1) value = value * 256 + buffer[offset + i]
    return value
  }
  const text = tarString(buffer, offset, length).trim()
  if (text === '') return 0
  const value = parseInt(text, 8)
  if (!Number.isFinite(value) || value < 0) {
    throw archiveError('archive-corrupt', 'The TAR archive has an invalid number field.')
  }
  return value
}

function parsePaxData(data) {
  const records = {}
  let p = 0
  while (p < data.length) {
    let space = -1
    for (let i = p; i < data.length; i += 1) {
      if (data[i] === 0x20) { space = i; break }
    }
    if (space === -1) break
    const length = parseInt(data.subarray(p, space).toString('latin1'), 10)
    if (!Number.isFinite(length) || length <= 0 || p + length > data.length) break
    const record = data.subarray(space + 1, p + length).toString('utf8')
    const eq = record.indexOf('=')
    if (eq > 0) {
      const key = record.slice(0, eq)
      const value = record.slice(eq + 1).replace(/\n$/, '')
      records[key] = value
    }
    p += length
  }
  return records
}

function tarChecksum(header) {
  let unsigned = 0
  let signed = 0
  for (let i = 0; i < 512; i += 1) {
    const byte = i >= 148 && i < 156 ? 0x20 : header[i]
    unsigned += byte
    signed += byte > 127 ? byte - 256 : byte
  }
  return { unsigned, signed }
}

function paxSize(value) {
  const size = Number(value)
  if (!Number.isSafeInteger(size) || size < 0) {
    throw archiveError('archive-corrupt', 'The TAR archive has an invalid PAX size.')
  }
  return size
}

function parseTar(buffer, signal) {
  const entries = []
  let offset = 0
  let pendingPath = null
  let pendingLongName = null
  let pendingSize = null
  const globalPax = {}
  while (offset + 512 <= buffer.length) {
    throwIfAborted(signal)
    const header = buffer.subarray(offset, offset + 512)
    let allZero = true
    for (let i = 0; i < 512; i += 1) {
      if (header[i] !== 0) { allZero = false; break }
    }
    if (allZero) break
    const storedChecksum = parseTarNumber(header, 148, 8)
    const checksum = tarChecksum(header)
    if (storedChecksum !== checksum.unsigned && storedChecksum !== checksum.signed) {
      throw archiveError('archive-corrupt', 'The TAR archive has an invalid header checksum.')
    }
    const typeFlagByte = header[156]
    const typeFlag = typeFlagByte === 0 ? '0' : String.fromCharCode(typeFlagByte)
    const metadata = typeFlag === 'x' || typeFlag === 'g' || typeFlag === 'L' || typeFlag === 'K'
    let size = parseTarNumber(header, 124, 12)
    if (!metadata && pendingSize !== null) {
      size = pendingSize
      pendingSize = null
    }
    if (size > ARCHIVE_LIMITS.maxExtractBytes) {
      throw archiveError('archive-too-large', 'A TAR archive entry exceeds the extraction limit.')
    }
    const dataStart = offset + 512
    const dataEnd = dataStart + size
    if (dataEnd > buffer.length) {
      throw archiveError('archive-corrupt', 'The TAR archive is truncated.')
    }
    const padded = Math.ceil(size / 512) * 512
    const data = buffer.subarray(dataStart, dataEnd)
    offset = dataStart + padded

    if (typeFlag === 'x' || typeFlag === 'g') {
      const records = parsePaxData(data)
      if (typeFlag === 'g') Object.assign(globalPax, records)
      else {
        if (records.path !== undefined) pendingPath = records.path
        if (records.size !== undefined) pendingSize = paxSize(records.size)
      }
      continue
    }
    if (typeFlag === 'L') {
      pendingLongName = data.toString('utf8').replace(/\0+$/, '')
      continue
    }
    if (typeFlag === 'K') continue

    let name = tarString(header, 0, 100)
    const prefix = tarString(header, 345, 155)
    if (prefix !== '') name = prefix + '/' + name
    if (pendingPath !== null) { name = pendingPath; pendingPath = null }
    if (pendingLongName !== null) { name = pendingLongName; pendingLongName = null }
    if (globalPax.path !== undefined && name === '') name = globalPax.path

    if (entries.length >= ARCHIVE_LIMITS.maxEntries) {
      throw archiveError('archive-too-large', `The archive has more than ${ARCHIVE_LIMITS.maxEntries} entries.`)
    }
    const mode = parseTarNumber(header, 100, 8) & 0o777
    if (typeFlag === '5') {
      entries.push({ name, type: 'directory', size: 0, data: Buffer.alloc(0), mode })
    } else if (typeFlag === '0') {
      entries.push({ name, type: 'file', size, data, mode })
    } else if (typeFlag === '1' || typeFlag === '2' || typeFlag === '3' || typeFlag === '4' || typeFlag === '6') {
      entries.push({ name, type: 'symlink', size: 0, data: Buffer.alloc(0), mode })
    } else {
      entries.push({ name, type: 'other', size: 0, data: Buffer.alloc(0), mode })
    }
  }
  return entries
}

// --- Public reading API --------------------------------------------------

/** Parse an archive and return its entries (without decompressing ZIP data). */
export async function parseArchive(buffer, filename, signal) {
  throwIfAborted(signal)
  const format = detectArchiveFormat(filename, buffer)
  if (format === null) {
    throw archiveError('archive-unsupported', 'This file is not a supported archive (ZIP, TAR, TAR.GZ, TGZ).')
  }
  if (format === 'zip') {
    return { format, entries: parseZip(buffer, signal) }
  }
  let tarBuffer = buffer
  if (format === 'tar.gz') {
    try {
      tarBuffer = await zlibAsync(gunzip, buffer, { maxOutputLength: ARCHIVE_LIMITS.maxExtractBytes })
    } catch (error) {
      if (error && error.name === 'AbortError') throw error
      if (error && (error.code === 'ERR_BUFFER_TOO_LARGE' || error.code === 'ERR_OUT_OF_RANGE')) {
        throw archiveError('archive-too-large', 'The decompressed archive exceeds the extraction limit.')
      }
      throw archiveError('archive-corrupt', `Cannot decompress the archive: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  throwIfAborted(signal)
  return { format, entries: parseTar(tarBuffer, signal) }
}

/** Read the content of one parsed archive entry. */
export async function readArchiveEntry(buffer, format, entry, maxOutputLength = ARCHIVE_LIMITS.maxExtractBytes, signal) {
  throwIfAborted(signal)
  if (entry.type !== 'file') return Buffer.alloc(0)
  if (format === 'zip') return await readZipEntry(buffer, entry, maxOutputLength, signal)
  if (entry.data === undefined) {
    throw archiveError('archive-corrupt', `Missing data for "${entry.name}".`)
  }
  if (entry.data.length > maxOutputLength) {
    throw archiveError('archive-too-large', `Archive entry "${entry.name}" exceeds the extraction limit.`)
  }
  return entry.data
}

// --- Creating archives ---------------------------------------------------

function validateCreateEntries(entries) {
  if (!Array.isArray(entries)) throw archiveError('archive-unsupported', 'Archive entries must be an array.')
  if (entries.length > ARCHIVE_LIMITS.maxEntries) {
    throw archiveError('archive-too-large', `An archive may contain at most ${ARCHIVE_LIMITS.maxEntries} entries.`)
  }
  let total = 0
  for (const entry of entries) {
    if (!entry || typeof entry.name !== 'string' || entry.name === '') {
      throw archiveError('archive-unsupported', 'Every archive entry needs a name.')
    }
    const size = entry.type === 'directory' ? 0 : (entry.data ? entry.data.length : 0)
    total += size
    if (total > ARCHIVE_LIMITS.maxCreateBytes) {
      throw archiveError('archive-too-large', 'The content is larger than the archive creation limit.')
    }
  }
}

/** Build a ZIP archive from `[{ name, type, data }]`. */
export async function createZip(entries, signal) {
  validateCreateEntries(entries)
  if (entries.length > 0xFFFF) {
    throw archiveError('archive-too-large', 'A ZIP archive may contain at most 65535 entries.')
  }
  const { dosTime, dosDate } = dosDateTime(new Date())
  const chunks = []
  const central = []
  let offset = 0
  for (const entry of entries) {
    throwIfAborted(signal)
    const isDirectory = entry.type === 'directory'
    const name = isDirectory && !entry.name.endsWith('/') ? entry.name + '/' : entry.name
    const nameBuffer = Buffer.from(name, 'utf8')
    const data = isDirectory ? Buffer.alloc(0) : (entry.data || Buffer.alloc(0))
    if (!isDirectory && data.length > 0xFFFFFFFF) {
      throw archiveError('archive-too-large', `"${name}" is too large for a ZIP archive.`)
    }
    const crc = isDirectory ? 0 : crc32(data)
    const compressed = isDirectory ? data : await zlibAsync(deflateRaw, data, {})
    const method = isDirectory ? 0 : 8
    const flags = 0x0800
    if (offset > 0xFFFFFFFF) {
      throw archiveError('archive-too-large', 'The ZIP archive is too large.')
    }

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(flags, 6)
    local.writeUInt16LE(method, 8)
    local.writeUInt16LE(dosTime, 10)
    local.writeUInt16LE(dosDate, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(compressed.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuffer.length, 26)
    local.writeUInt16LE(0, 28)
    chunks.push(local, nameBuffer, compressed)

    const directory = Buffer.alloc(46)
    directory.writeUInt32LE(0x02014b50, 0)
    directory.writeUInt16LE(0x031E, 4)
    directory.writeUInt16LE(20, 6)
    directory.writeUInt16LE(flags, 8)
    directory.writeUInt16LE(method, 10)
    directory.writeUInt16LE(dosTime, 12)
    directory.writeUInt16LE(dosDate, 14)
    directory.writeUInt32LE(crc, 16)
    directory.writeUInt32LE(compressed.length, 20)
    directory.writeUInt32LE(data.length, 24)
    directory.writeUInt16LE(nameBuffer.length, 28)
    directory.writeUInt16LE(0, 30)
    directory.writeUInt16LE(0, 32)
    directory.writeUInt16LE(0, 34)
    directory.writeUInt16LE(0, 36)
    const mode = isDirectory ? 0o040755 : 0o100644
    directory.writeUInt32LE(((mode << 16) >>> 0), 38)
    directory.writeUInt32LE(offset, 42)
    central.push(directory, nameBuffer)

    offset += local.length + nameBuffer.length + compressed.length
  }
  const centralBuffer = Buffer.concat(central)
  if (offset + centralBuffer.length > 0xFFFFFFFF) {
    throw archiveError('archive-too-large', 'The ZIP archive is too large.')
  }
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralBuffer.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)
  return Buffer.concat([...chunks, centralBuffer, eocd])
}

function writeOctal(buffer, offset, length, value) {
  const text = value.toString(8).padStart(length - 1, '0').slice(-(length - 1))
  buffer.write(text, offset, length - 1, 'ascii')
  buffer[offset + length - 1] = 0
}

function paxRecord(key, value) {
  const rest = ` ${key}=${value}\n`
  const restLength = Buffer.byteLength(rest, 'utf8')
  let digits = 1
  while (String(digits + restLength).length !== digits) digits = String(digits + restLength).length
  return `${digits + restLength}${rest}`
}

function splitTarName(name) {
  if (Buffer.byteLength(name, 'utf8') <= 100) return { name, prefix: '' }
  for (let i = name.length - 1; i > 0; i -= 1) {
    if (name[i] !== '/') continue
    const prefix = name.slice(0, i)
    const rest = name.slice(i + 1)
    if (Buffer.byteLength(prefix, 'utf8') <= 155 && Buffer.byteLength(rest, 'utf8') <= 100) {
      return { name: rest, prefix }
    }
  }
  return null
}

function tarHeader({ name, prefix, size, typeFlag, mode, mtime }) {
  const header = Buffer.alloc(512)
  header.write(name, 0, Math.min(100, Buffer.byteLength(name, 'utf8')), 'utf8')
  if (prefix) header.write(prefix, 345, Math.min(155, Buffer.byteLength(prefix, 'utf8')), 'utf8')
  writeOctal(header, 100, 8, mode)
  writeOctal(header, 108, 8, 0)
  writeOctal(header, 116, 8, 0)
  writeOctal(header, 124, 12, size)
  writeOctal(header, 136, 12, mtime)
  header.fill(0x20, 148, 156)
  header[156] = typeFlag.charCodeAt(0)
  header.write('ustar\0', 257, 6, 'ascii')
  header.write('00', 263, 2, 'ascii')
  let checksum = 0
  for (let i = 0; i < 512; i += 1) checksum += header[i]
  header.write(checksum.toString(8).padStart(6, '0'), 148, 6, 'ascii')
  header[154] = 0
  header[155] = 0x20
  return header
}

/** Build an uncompressed TAR archive from `[{ name, type, data }]`. */
export function createTar(entries, signal) {
  validateCreateEntries(entries)
  const chunks = []
  const mtime = Math.floor(Date.now() / 1000)
  for (const entry of entries) {
    throwIfAborted(signal)
    const isDirectory = entry.type === 'directory'
    let name = isDirectory && !entry.name.endsWith('/') ? entry.name + '/' : entry.name
    const data = isDirectory ? Buffer.alloc(0) : (entry.data || Buffer.alloc(0))
    if (!isDirectory && data.length > 0o77777777777) {
      throw archiveError('archive-too-large', `"${name}" is too large for a TAR archive.`)
    }
    let split = splitTarName(name)
    if (split === null) {
      const paxData = Buffer.from(paxRecord('path', name), 'utf8')
      const paxName = 'PaxHeaders/' + (name.split('/').pop() || 'entry').slice(0, 60)
      chunks.push(tarHeader({
        name: paxName,
        prefix: '',
        size: paxData.length,
        typeFlag: 'x',
        mode: 0o644,
        mtime,
      }))
      chunks.push(paxData)
      const padding = (512 - (paxData.length % 512)) % 512
      if (padding > 0) chunks.push(Buffer.alloc(padding))
      const fallback = Buffer.from(name, 'utf8')
      let truncated = fallback.subarray(0, 100).toString('utf8')
      while (Buffer.byteLength(truncated, 'utf8') > 100) truncated = truncated.slice(0, -1)
      split = { name: truncated, prefix: '' }
    }
    chunks.push(tarHeader({
      name: split.name,
      prefix: split.prefix,
      size: data.length,
      typeFlag: isDirectory ? '5' : '0',
      mode: isDirectory ? 0o755 : 0o644,
      mtime,
    }))
    if (data.length > 0) {
      chunks.push(data)
      const padding = (512 - (data.length % 512)) % 512
      if (padding > 0) chunks.push(Buffer.alloc(padding))
    }
  }
  chunks.push(Buffer.alloc(1024))
  return Buffer.concat(chunks)
}

/** Build a gzip-compressed TAR archive from `[{ name, type, data }]`. */
export async function createTarGz(entries, signal) {
  const tar = createTar(entries, signal)
  return await zlibAsync(gzip, tar, {})
}
