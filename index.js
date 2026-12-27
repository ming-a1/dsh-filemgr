/**
 * Host half of the dsh-filemgr bundle.
 *
 * One implementation backs both callers:
 * - the authenticated Web route `POST /workspace-file-manager/api` used by the page;
 * - the `workspace_file_manager` agent tool.
 *
 * Every request resolves its workspace root dynamically: a registered Workspace id
 * maps to that Workspace's canonical path, and a Session id maps to the scope that
 * `workspaceFiles.scopeOf` resolves from the live sandbox policy or the stored header.
 * Relative paths are normalized and confined to that root before any filesystem call.
 */
import {
  chmod as chmodNode,
  mkdir as mkdirNode,
  rename as renameNode,
  rm as rmNode,
  rmdir as rmdirNode,
} from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { basename as basenamePath, dirname as dirnamePath, join as joinPath } from 'node:path'
import {
  ARCHIVE_LIMITS,
  createTar,
  createTarGz,
  createZip,
  detectArchiveFormat,
  parseArchive,
  readArchiveEntry,
  safeEntryName,
} from './archive.js'

const API_ROUTE = '/workspace-file-manager/api'
const DOWNLOAD_ROUTE = '/workspace-file-manager/download'
const MAX_TEXT_BYTES = 2 * 1024 * 1024
const BODY_LIMIT = 16 * 1024 * 1024
const DOWNLOAD_CHUNK = 1024 * 1024
const MAX_ARCHIVE_JOBS = 1
const IS_WINDOWS = process.platform === 'win32'

let archiveJobs = 0
const archiveWaiters = []

const IMAGE_CONTENT_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jfif: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  avif: 'image/avif',
  ico: 'image/x-icon',
}

function imageContentType(filename) {
  const lower = filename.toLowerCase()
  const dot = lower.lastIndexOf('.')
  if (dot === -1) return null
  return IMAGE_CONTENT_TYPES[lower.slice(dot + 1)] || null
}

function throwIfAborted(signal) {
  if (signal && signal.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new Error('The operation was aborted.')
  }
}

function acquireArchiveSlot(signal) {
  throwIfAborted(signal)
  if (archiveJobs < MAX_ARCHIVE_JOBS) {
    archiveJobs += 1
    return Promise.resolve()
  }
  return new Promise((resolve, reject) => {
    const waiter = { resolve, reject, signal, onAbort: null }
    if (signal) {
      waiter.onAbort = () => {
        const index = archiveWaiters.indexOf(waiter)
        if (index !== -1) archiveWaiters.splice(index, 1)
        reject(signal.reason instanceof Error ? signal.reason : new Error('The operation was aborted.'))
      }
      signal.addEventListener('abort', waiter.onAbort, { once: true })
    }
    archiveWaiters.push(waiter)
  })
}

function releaseArchiveSlot() {
  archiveJobs -= 1
  while (archiveJobs < MAX_ARCHIVE_JOBS && archiveWaiters.length > 0) {
    const waiter = archiveWaiters.shift()
    if (waiter.signal && waiter.onAbort) waiter.signal.removeEventListener('abort', waiter.onAbort)
    if (waiter.signal && waiter.signal.aborted) continue
    archiveJobs += 1
    waiter.resolve()
  }
}

async function withArchiveSlot(signal, run) {
  await acquireArchiveSlot(signal)
  try {
    return await run()
  } finally {
    releaseArchiveSlot()
  }
}

export const inject = ['fs', 'webServer', 'workspaceFiles', 'workspaceRegistry']

class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

function fail(status, code, message) {
  return new ApiError(status, code, message)
}

export function apply(ctx) {
  ctx.effect(
    () => ctx.webServer.register({
      kind: 'exact',
      path: API_ROUTE,
      auth: 'required',
      handler: (req, res) => {
        void handleHttp(ctx, req, res)
      },
    }),
    'workspace-file-manager: API route',
  )

  ctx.effect(
    () => ctx.webServer.register({
      kind: 'exact',
      path: DOWNLOAD_ROUTE,
      auth: 'required',
      handler: (req, res) => {
        void handleDownload(ctx, req, res)
      },
    }),
    'workspace-file-manager: download route',
  )

  ctx.inject(['tools'], (toolCtx) => {
    toolCtx.tools.register(createTool(toolCtx))
  })
}

/** Stream one workspace file as an attachment; the path is resolved again per request. */
async function handleDownload(ctx, req, res) {
  let started = false
  let finished = false
  const abort = new AbortController()
  res.on('close', () => {
    if (!finished) abort.abort()
  })
  try {
    if (req.method !== 'GET') {
      res.writeHead(405, { allow: 'GET', 'content-type': 'text/plain; charset=utf-8' })
      res.end('method not allowed')
      return
    }
    const url = new URL(req.url ?? '', 'http://localhost')
    const workspaceId = url.searchParams.get('workspaceId') ?? ''
    const rel = normalizeRel(url.searchParams.get('path') ?? '', false)
    const info = await resolveRoot(ctx, { workspaceId }, { signal: abort.signal })
    const { target } = await resolveInside(ctx, info.root, rel, abort.signal)
    const stat = await ctx.fs.stat(target, abort.signal)
    if (!stat) throw fail(404, 'not-found', `File not found: ${rel}`)
    if (stat.type !== 'file') throw fail(400, 'not-a-file', `Not a file: ${rel}`)

    const filename = rel.slice(rel.lastIndexOf('/') + 1)
    const ascii = filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_') || 'download'
    const encoded = encodeURIComponent(filename).replace(/['()]/g, (character) => {
      return '%' + character.charCodeAt(0).toString(16).toUpperCase()
    })
    const inline = url.searchParams.get('inline') === '1'
    const imageType = inline ? imageContentType(rel) : null
    res.writeHead(200, {
      'content-type': imageType ?? 'application/octet-stream',
      'content-disposition': `${imageType ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encoded}`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...(typeof stat.size === 'number' ? { 'content-length': String(stat.size) } : {}),
    })
    started = true

    const writeChunk = (buffer) => {
      if (abort.signal.aborted) return Promise.reject(new Error('client disconnected'))
      if (res.write(buffer)) return Promise.resolve()
      return new Promise((resolve, reject) => {
        const onDrain = () => {
          abort.signal.removeEventListener('abort', onAbort)
          resolve()
        }
        const onAbort = () => {
          res.off('drain', onDrain)
          reject(new Error('client disconnected'))
        }
        res.once('drain', onDrain)
        abort.signal.addEventListener('abort', onAbort, { once: true })
      })
    }
    let offset = 0
    while (true) {
      const chunk = await ctx.fs.readByteRange(target, { offset, length: DOWNLOAD_CHUNK }, abort.signal)
      if (chunk.length === 0) break
      offset += chunk.length
      await writeChunk(Buffer.from(chunk))
      if (chunk.length < DOWNLOAD_CHUNK) break
    }
    finished = true
    res.end()
  } catch (error) {
    if (started) {
      try {
        res.destroy()
      } catch {
        // The socket is already gone.
      }
      return
    }
    respondJson(res, statusForError(error), {
      ok: false,
      error: { code: codeOf(error), message: messageOf(error) },
    })
  }
}

async function handleHttp(ctx, req, res) {
  const abort = new AbortController()
  const onClose = () => {
    if (!res.writableEnded) abort.abort()
  }
  res.on('close', onClose)
  try {
    if (req.method !== 'POST') {
      res.writeHead(405, { allow: 'POST', 'content-type': 'text/plain; charset=utf-8' })
      res.end('method not allowed')
      return
    }
    const contentType = String(req.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase()
    if (contentType !== 'application/json') {
      res.writeHead(415, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('content-type must be application/json')
      return
    }
    const raw = await readBody(req, BODY_LIMIT, abort.signal)
    let payload
    try {
      payload = JSON.parse(raw)
    } catch {
      throw fail(400, 'bad-request', 'Request body is not valid JSON.')
    }
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
      throw fail(400, 'bad-request', 'Request body must be a JSON object.')
    }
    const result = await runOperation(ctx, payload, { signal: abort.signal })
    respondJson(res, 200, { ok: true, ...result })
  } catch (error) {
    respondJson(res, statusForError(error), {
      ok: false,
      error: { code: codeOf(error), message: messageOf(error) },
    })
  } finally {
    res.off('close', onClose)
  }
}

function readBody(req, limit = BODY_LIMIT, signal) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'])
    if (Number.isFinite(declared) && declared > limit) {
      reject(fail(413, 'too-large', 'The request body is too large.'))
      return
    }
    let size = 0
    let settled = false
    const chunks = []
    const finish = (fn) => {
      if (settled) return
      settled = true
      req.off('data', onData)
      req.off('end', onEnd)
      req.off('error', onError)
      if (signal) signal.removeEventListener('abort', onAbort)
      fn()
    }
    const onAbort = () => finish(() => reject(signal.reason instanceof Error ? signal.reason : new Error('The operation was aborted.')))
    const onData = (chunk) => {
      if (settled) return
      size += chunk.length
      if (size > limit) {
        finish(() => reject(fail(413, 'too-large', 'The request body is too large.')))
        return
      }
      chunks.push(chunk)
    }
    const onEnd = () => finish(() => resolve(Buffer.concat(chunks).toString('utf8')))
    const onError = (error) => finish(() => reject(error))
    if (signal && signal.aborted) {
      onAbort()
      return
    }
    if (signal) signal.addEventListener('abort', onAbort, { once: true })
    req.on('data', onData)
    req.on('end', onEnd)
    req.on('error', onError)
  })
}

function respondJson(res, status, value) {
  try {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(value))
  } catch {
    // The socket is already gone; nothing left to report.
  }
}

function messageOf(error) {
  if (error instanceof Error && error.message) return error.message
  return String(error)
}

function codeOf(error) {
  if (error && typeof error.code === 'string' && error.code !== '') return error.code
  return 'internal-error'
}

function statusForError(error) {
  if (error instanceof ApiError) return error.status
  switch (error && error.code) {
    case 'FS_NOT_FOUND': return 404
    case 'FS_PERMISSION_DENIED':
    case 'FS_SANDBOX_DENIED': return 403
    case 'FS_TOO_LARGE': return 413
    case 'FS_ALREADY_EXISTS':
    case 'FS_NOT_OBSERVED':
    case 'FS_STALE_VERSION': return 409
    case 'FS_NOT_DIRECTORY':
    case 'FS_NOT_REGULAR_FILE':
    case 'FS_NOT_TEXT':
    case 'FS_SAME_TARGET':
    case 'FS_AMBIGUOUS_EDIT':
    case 'FS_EDIT_NOT_FOUND':
    case 'FS_PATCH_MISMATCH': return 400
    case 'archive-unsupported':
    case 'archive-corrupt':
    case 'archive-unsafe-path':
    case 'archive-encrypted':
    case 'archive-unsupported-entry': return 400
    case 'archive-too-large': return 413
    default: return 500
  }
}

/**
 * Resolve the workspace root for one operation.
 *
 * The agent tool always passes its own live session; the Web route selects a
 * Workspace id or a Session id. The root is never cached, so the next request
 * observes a moved session directory or an updated Workspace registry.
 */
async function resolveRoot(ctx, input, options = {}) {
  const signal = options.signal
  if (options.session) {
    const scope = await ctx.workspaceFiles.scopeOf(options.session.id, signal)
    if (!scope) throw fail(404, 'workspace-not-found', 'The current session has no working directory.')
    return { root: scope.workspaceRoot, source: 'session', session: options.session, signal }
  }
  if (typeof input.workspaceId === 'string' && input.workspaceId !== '') {
    const workspace = ctx.workspaceRegistry.get(input.workspaceId)
    if (!workspace) throw fail(404, 'workspace-not-found', 'That workspace is not registered.')
    return { root: workspace.path, source: 'workspace', session: undefined, signal }
  }
  if (typeof input.sessionId === 'string' && input.sessionId !== '') {
    const scope = await ctx.workspaceFiles.scopeOf(input.sessionId, signal)
    if (!scope) throw fail(404, 'workspace-not-found', 'That session has no working directory.')
    const sessions = typeof ctx.get === 'function' ? ctx.get('sessions') : undefined
    const session = sessions && typeof sessions.get === 'function' ? sessions.get(input.sessionId) : undefined
    if (!session) {
      throw fail(409, 'session-not-active', 'That session is not active; select its workspace instead.')
    }
    return { root: scope.workspaceRoot, source: 'session', session, signal }
  }
  throw fail(400, 'workspace-required', 'Select a workspace or session first.')
}

async function runOperation(ctx, input, options = {}) {
  const action = input.action
  if (typeof action !== 'string' || action === '') {
    throw fail(400, 'bad-request', 'Missing action.')
  }
  const info = await resolveRoot(ctx, input, options)
  switch (action) {
    case 'workspace': return { root: info.root, source: info.source }
    case 'list': return listDirectory(ctx, info, input)
    case 'stat': return statFile(ctx, info, input)
    case 'read': return readFile(ctx, info, input)
    case 'create': return createFile(ctx, info, input)
    case 'write': return writeFile(ctx, info, input)
    case 'mkdir': return makeDirectory(ctx, info, input)
    case 'rename': return renameEntry(ctx, info, input)
    case 'delete': return deleteEntry(ctx, info, input)
    case 'archive-list': return archiveList(ctx, info, input)
    case 'archive-extract': return archiveExtract(ctx, info, input)
    case 'archive-create': return archiveCreate(ctx, info, input)
    default: throw fail(400, 'unknown-action', `Unknown action: ${action}`)
  }
}

function normalizeRel(value, allowEmpty) {
  if (value === undefined || value === null) value = ''
  if (typeof value !== 'string') throw fail(400, 'bad-path', 'Path must be a string.')
  if (value.includes('\0')) throw fail(400, 'bad-path', 'Path contains a NUL byte.')
  const unified = IS_WINDOWS ? value.replace(/\\/g, '/') : value
  if (unified.startsWith('/') || (IS_WINDOWS && /^[A-Za-z]:/.test(unified))) {
    throw fail(400, 'bad-path', 'Paths must be relative to the workspace root.')
  }
  const parts = []
  for (const part of unified.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') throw fail(400, 'bad-path', 'Paths may not contain "..".')
    parts.push(part)
  }
  const rel = parts.join('/')
  if (rel === '' && !allowEmpty) throw fail(400, 'bad-path', 'Path must not be empty.')
  return rel
}

function validName(value) {
  if (typeof value !== 'string' || value.length === 0) {
    throw fail(400, 'bad-name', 'Name must not be empty.')
  }
  if (value.length > 255) throw fail(400, 'bad-name', 'Name is too long.')
  if (value === '.' || value === '..') throw fail(400, 'bad-name', 'Name may not be "." or "..".')
  if (value.includes('/') || value.includes('\0') || (IS_WINDOWS && value.includes('\\'))) {
    throw fail(400, 'bad-name', 'Name may not contain path separators.')
  }
  return value
}

function parentOf(rel) {
  const index = rel.lastIndexOf('/')
  return index === -1 ? '' : rel.slice(0, index)
}

function baseNameOf(rel) {
  const index = rel.lastIndexOf('/')
  return index === -1 ? rel : rel.slice(index + 1)
}

async function lexicalInfo(ctx, root, rel, signal) {
  return ctx.fs.lstat(rel === '' ? root : rel, { cwd: root }, signal)
}

/** Resolve a relative path and require its canonical target to stay under the root. */
async function resolveInside(ctx, root, rel, signal) {
  const rootTarget = await ctx.fs.resolve(root, signal ? { signal } : undefined)
  const target = await ctx.fs.resolve(rel === '' ? '.' : rel, signal ? { cwd: root, signal } : { cwd: root })
  if (!ctx.fs.contains(rootTarget, target)) {
    throw fail(403, 'outside-workspace', 'The path leaves the workspace.')
  }
  return { rootTarget, target }
}

function policyFor(ctx, info) {
  const sandboxPolicy = typeof ctx.get === 'function' ? ctx.get('sandboxPolicy') : undefined
  if (!sandboxPolicy) return undefined
  if (info.session) return sandboxPolicy.resolve({ session: info.session })
  const base = sandboxPolicy.resolve({})
  return { ...base, workspaceRoot: info.root }
}

function assertWritable(policy) {
  if (policy && policy.mode === 'read-only') {
    throw fail(403, 'sandbox-read-only', 'The current sandbox mode is read-only, so this change is not allowed.')
  }
}

/** Translate a Node errno failure from a host-backed folder operation. */
function hostFailure(error, rel) {
  switch (error && error.code) {
    case 'ENOENT': return fail(404, 'not-found', `Entry not found: ${rel}`)
    case 'EEXIST':
    case 'ENOTEMPTY': return fail(409, 'already-exists', `"${rel}" already exists or is not empty.`)
    case 'ENOTDIR': return fail(400, 'not-directory', `Not a folder: ${rel}`)
    case 'EISDIR': return fail(409, 'is-directory', `"${rel}" is a folder.`)
    case 'EACCES':
    case 'EPERM': return fail(403, 'permission-denied', `Permission denied: ${rel}`)
    default: return error
  }
}

/** The Node path for a host-backed target; remote execution worlds are refused. */
function hostPathFor(ctx, target) {
  const processPath = ctx.fs.processPath(target)
  if (typeof processPath !== 'string' || processPath === '') {
    throw fail(500, 'path-unavailable', 'The filesystem did not report a process path.')
  }
  if (typeof ctx.fs.processPathFromHostPath !== 'function'
    || ctx.fs.processPathFromHostPath(processPath) === undefined) {
    throw fail(400, 'unsupported-filesystem', 'This folder operation is only available on the host filesystem.')
  }
  return processPath
}

async function requireExistingParent(ctx, root, rel, signal) {
  const parentRel = parentOf(rel)
  const parent = await lexicalInfo(ctx, root, parentRel, signal)
  if (!parent || parent.type !== 'directory') {
    throw fail(404, 'parent-not-found', `The parent folder of "${rel}" does not exist.`)
  }
}

async function listDirectory(ctx, info, input) {
  const rel = normalizeRel(input.dir, true)
  const { target } = await resolveInside(ctx, info.root, rel, info.signal)
  const stat = await ctx.fs.stat(target, info.signal)
  if (!stat) throw fail(404, 'not-found', `Folder not found: ${rel || '/'}`)
  if (stat.type !== 'directory') throw fail(400, 'not-directory', `Not a folder: ${rel || '/'}`)

  const entries = await ctx.fs.listDir(target, info.signal)
  const mapped = entries.map((entry) => ({
    name: entry.name,
    type: entry.type === 'directory' ? 'directory' : entry.type === 'file' ? 'file' : 'other',
    ...(typeof entry.size === 'number' ? { size: entry.size } : {}),
  }))
  mapped.sort((left, right) => {
    const leftRank = left.type === 'directory' ? 0 : 1
    const rightRank = right.type === 'directory' ? 0 : 1
    if (leftRank !== rightRank) return leftRank - rightRank
    const a = left.name.toLowerCase()
    const b = right.name.toLowerCase()
    return a < b ? -1 : a > b ? 1 : 0
  })
  return { root: info.root, dir: rel, entries: mapped }
}

async function readFile(ctx, info, input) {
  const rel = normalizeRel(input.path, false)
  const { target } = await resolveInside(ctx, info.root, rel, info.signal)
  const stat = await ctx.fs.stat(target, info.signal)
  if (!stat) throw fail(404, 'not-found', `File not found: ${rel}`)
  if (stat.type !== 'file') throw fail(400, 'not-a-file', `Not a file: ${rel}`)
  if (typeof stat.size === 'number' && stat.size > MAX_TEXT_BYTES) {
    throw fail(413, 'too-large', `"${rel}" is larger than ${MAX_TEXT_BYTES} bytes and cannot be edited here.`)
  }
  let bytes
  let content
  try {
    bytes = Buffer.from(await ctx.fs.readBytes(target, info.signal, MAX_TEXT_BYTES))
  } catch (error) {
    if (error && error.code === 'FS_TOO_LARGE') {
      throw fail(413, 'too-large', `"${rel}" is larger than ${MAX_TEXT_BYTES} bytes and cannot be edited here.`)
    }
    throw error
  }
  if (bytes.includes(0)) throw fail(415, 'not-text', `"${rel}" is not a UTF-8 text file.`)
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw fail(415, 'not-text', `"${rel}" is not a UTF-8 text file.`)
  }
  return { root: info.root, path: rel, content, size: bytes.length, version: stat.version }
}

async function statFile(ctx, info, input) {
  const rel = normalizeRel(input.path, false)
  const { target } = await resolveInside(ctx, info.root, rel, info.signal)
  const stat = await ctx.fs.stat(target, info.signal)
  if (!stat) throw fail(404, 'not-found', `File not found: ${rel}`)
  if (stat.type !== 'file') throw fail(400, 'not-a-file', `Not a file: ${rel}`)
  return {
    root: info.root,
    path: rel,
    size: typeof stat.size === 'number' ? stat.size : undefined,
    version: stat.version,
  }
}

/** Create a new text file; an existing path is never overwritten. */
async function createFile(ctx, info, input) {
  const rel = normalizeRel(input.path, false)
  const content = input.content === undefined ? '' : input.content
  if (typeof content !== 'string') throw fail(400, 'bad-request', 'content must be a string.')
  const bytes = Buffer.byteLength(content, 'utf8')
  if (bytes > MAX_TEXT_BYTES) {
    throw fail(413, 'too-large', `Content is larger than ${MAX_TEXT_BYTES} bytes.`)
  }

  const existing = await lexicalInfo(ctx, info.root, rel, info.signal)
  if (existing) throw fail(409, 'already-exists', `"${rel}" already exists.`)
  await requireExistingParent(ctx, info.root, rel, info.signal)

  const { target } = await resolveInside(ctx, info.root, rel, info.signal)
  const policy = policyFor(ctx, info)
  assertWritable(policy)
  let outcome
  try {
    outcome = await ctx.fs.writeText(target, content, { kind: 'createIfAbsent' }, info.signal, policy)
  } catch (error) {
    if (error && (
      error.code === 'FS_ALREADY_EXISTS'
      || error.code === 'FS_NOT_OBSERVED'
      || error.code === 'FS_STALE_VERSION'
    )) {
      throw fail(409, 'already-exists', `"${rel}" already exists.`)
    }
    throw error
  }
  return { root: info.root, path: rel, bytes, operation: outcome.operation, version: outcome.version }
}

async function writeFile(ctx, info, input) {
  const rel = normalizeRel(input.path, false)
  if (typeof input.content !== 'string') throw fail(400, 'bad-request', 'content must be a string.')
  const bytes = Buffer.byteLength(input.content, 'utf8')
  if (bytes > MAX_TEXT_BYTES) {
    throw fail(413, 'too-large', `Content is larger than ${MAX_TEXT_BYTES} bytes.`)
  }

  const existing = await lexicalInfo(ctx, info.root, rel, info.signal)
  if (existing) {
    if (existing.type === 'directory') throw fail(409, 'is-directory', `"${rel}" is a folder.`)
    if (existing.type !== 'file') throw fail(400, 'not-regular-file', `"${rel}" is not a regular file.`)
  } else {
    await requireExistingParent(ctx, info.root, rel, info.signal)
  }

  const { target } = await resolveInside(ctx, info.root, rel, info.signal)
  const policy = policyFor(ctx, info)
  assertWritable(policy)
  const expected = typeof input.version === 'string' && input.version !== ''
    ? { kind: 'replaceIfVersion', version: input.version }
    : undefined
  const outcome = await ctx.fs.writeText(target, input.content, expected, info.signal, policy)
  return { root: info.root, path: rel, bytes, operation: outcome.operation, version: outcome.version }
}

async function makeDirectory(ctx, info, input) {
  const rel = normalizeRel(input.path, false)
  const existing = await lexicalInfo(ctx, info.root, rel, info.signal)
  if (existing) throw fail(409, 'already-exists', `"${rel}" already exists.`)
  await requireExistingParent(ctx, info.root, rel, info.signal)

  const { target } = await resolveInside(ctx, info.root, rel, info.signal)
  const policy = policyFor(ctx, info)
  assertWritable(policy)
  const hostPath = hostPathFor(ctx, target)
  throwIfAborted(info.signal)
  try {
    await mkdirNode(hostPath)
  } catch (error) {
    throw hostFailure(error, rel)
  }
  throwIfAborted(info.signal)
  return { root: info.root, path: rel }
}

async function renameEntry(ctx, info, input) {
  const rel = normalizeRel(input.path, false)
  const name = validName(input.name)
  const parent = parentOf(rel)
  const nextRel = parent === '' ? name : `${parent}/${name}`
  if (nextRel === rel) return { root: info.root, from: rel, to: nextRel }

  const source = await lexicalInfo(ctx, info.root, rel, info.signal)
  if (!source) throw fail(404, 'not-found', `Entry not found: ${rel}`)
  if (source.type !== 'file' && source.type !== 'directory') {
    throw fail(400, 'unsupported-entry', 'Only regular files and folders can be renamed.')
  }
  const destination = await lexicalInfo(ctx, info.root, nextRel, info.signal)
  if (destination) throw fail(409, 'already-exists', `"${nextRel}" already exists.`)

  const policy = policyFor(ctx, info)
  assertWritable(policy)
  const sourceTarget = await resolveInside(ctx, info.root, rel, info.signal)
  const destinationTarget = await resolveInside(ctx, info.root, nextRel, info.signal)
  const from = hostPathFor(ctx, sourceTarget.target)
  const to = hostPathFor(ctx, destinationTarget.target)
  throwIfAborted(info.signal)
  try {
    await renameNode(from, to)
  } catch (error) {
    throw hostFailure(error, nextRel)
  }
  throwIfAborted(info.signal)
  return { root: info.root, from: rel, to: nextRel }
}

async function deleteEntry(ctx, info, input) {
  const rel = normalizeRel(input.path, false)
  const entry = await lexicalInfo(ctx, info.root, rel, info.signal)
  if (!entry) throw fail(404, 'not-found', `Entry not found: ${rel}`)
  if (entry.type !== 'file' && entry.type !== 'directory') {
    throw fail(400, 'unsupported-entry', 'Only regular files and folders can be deleted.')
  }

  const policy = policyFor(ctx, info)
  assertWritable(policy)
  const { target } = await resolveInside(ctx, info.root, rel, info.signal)

  if (entry.type === 'file') {
    await ctx.fs.deleteFile(target, undefined, info.signal, policy)
    return { root: info.root, path: rel, type: 'file' }
  }

  const hostPath = hostPathFor(ctx, target)
  throwIfAborted(info.signal)
  try {
    if (input.recursive === true) {
      await rmNode(hostPath, { recursive: true, force: false })
    } else {
      await rmdirNode(hostPath)
    }
  } catch (error) {
    if (error && (error.code === 'ENOTEMPTY' || error.code === 'EEXIST')) {
      throw fail(409, 'directory-not-empty', `Folder "${rel}" is not empty. Choose recursive deletion to delete it with its contents.`)
    }
    throw hostFailure(error, rel)
  }
  throwIfAborted(info.signal)
  return { root: info.root, path: rel, type: 'directory' }
}

function translateArchiveError(error) {
  if (error && typeof error.code === 'string' && error.code.startsWith('archive-')) {
    const status = error.code === 'archive-too-large' ? 413 : 400
    return fail(status, error.code, error.message)
  }
  return error
}

async function readArchiveBuffer(ctx, target, rel, signal) {
  try {
    return Buffer.from(await ctx.fs.readBytes(target, signal, ARCHIVE_LIMITS.maxArchiveBytes))
  } catch (error) {
    if (error && error.code === 'FS_TOO_LARGE') {
      throw fail(413, 'archive-too-large', `"${rel}" is larger than ${ARCHIVE_LIMITS.maxArchiveBytes} bytes and cannot be handled here.`)
    }
    throw error
  }
}

function stripArchiveExtension(name) {
  const lower = name.toLowerCase()
  if (lower.endsWith('.tar.gz')) return name.slice(0, -7) || 'extracted'
  if (lower.endsWith('.tgz')) return name.slice(0, -4) || 'extracted'
  if (lower.endsWith('.zip')) return name.slice(0, -4) || 'extracted'
  if (lower.endsWith('.tar')) return name.slice(0, -4) || 'extracted'
  return name + '-extracted'
}

async function archiveList(ctx, info, input) {
  const rel = normalizeRel(input.path, false)
  const { target } = await resolveInside(ctx, info.root, rel, info.signal)
  const stat = await ctx.fs.stat(target, info.signal)
  if (!stat) throw fail(404, 'not-found', `File not found: ${rel}`)
  if (stat.type !== 'file') throw fail(400, 'not-a-file', `Not a file: ${rel}`)

  return withArchiveSlot(info.signal, async () => {
    const buffer = await readArchiveBuffer(ctx, target, rel, info.signal)
    let parsed
    try {
      parsed = await parseArchive(buffer, rel, info.signal)
    } catch (error) {
      throw translateArchiveError(error)
    }

    let totalSize = 0
    const entries = parsed.entries.map((entry) => {
      let name = entry.name
      let unsafe = false
      try {
        name = safeEntryName(entry.name) || entry.name
      } catch {
        unsafe = true
      }
      if (entry.type === 'file' && Number.isFinite(entry.size)) totalSize += entry.size
      return {
        name,
        type: entry.type,
        size: Number.isFinite(entry.size) ? entry.size : 0,
        ...(typeof entry.compressedSize === 'number' ? { compressedSize: entry.compressedSize } : {}),
        ...(entry.flags && (entry.flags & 1) ? { encrypted: true } : {}),
        ...(unsafe ? { unsafe: true } : {}),
      }
    })
    return {
      root: info.root,
      path: rel,
      format: parsed.format,
      size: typeof stat.size === 'number' ? stat.size : buffer.length,
      totalSize,
      entries,
    }
  })
}

async function archiveExtract(ctx, info, input) {
  return withArchiveSlot(info.signal, () => archiveExtractImpl(ctx, info, input))
}

async function archiveExtractImpl(ctx, info, input) {
  const rel = normalizeRel(input.path, false)
  const { target } = await resolveInside(ctx, info.root, rel, info.signal)
  const stat = await ctx.fs.stat(target, info.signal)
  if (!stat) throw fail(404, 'not-found', `File not found: ${rel}`)
  if (stat.type !== 'file') throw fail(400, 'not-a-file', `Not a file: ${rel}`)

  const parent = parentOf(rel)
  let destRel
  if (input.dest !== undefined && input.dest !== null && input.dest !== '') {
    destRel = normalizeRel(input.dest, false)
  } else {
    const folder = stripArchiveExtension(baseNameOf(rel))
    destRel = normalizeRel(parent === '' ? folder : parent + '/' + folder, false)
  }
  if (destRel === rel) {
    throw fail(409, 'already-exists', 'The destination must differ from the archive.')
  }

  const policy = policyFor(ctx, info)
  assertWritable(policy)

  const existing = await lexicalInfo(ctx, info.root, destRel, info.signal)
  const overwrite = input.overwrite === true
  if (existing && (existing.type !== 'directory' || !overwrite)) {
    throw fail(409, 'already-exists', `Destination "${destRel}" already exists.`)
  }
  const destParent = parentOf(destRel)
  const parentInfo = await lexicalInfo(ctx, info.root, destParent, info.signal)
  if (!parentInfo || parentInfo.type !== 'directory') {
    throw fail(404, 'parent-not-found', `The parent folder of "${destRel}" does not exist.`)
  }

  const buffer = await readArchiveBuffer(ctx, target, rel, info.signal)
  let parsed
  try {
    parsed = await parseArchive(buffer, rel, info.signal)
  } catch (error) {
    throw translateArchiveError(error)
  }
  if (parsed.entries.length > ARCHIVE_LIMITS.maxEntries) {
    throw fail(413, 'archive-too-large', `The archive has more than ${ARCHIVE_LIMITS.maxEntries} entries.`)
  }

  const plan = []
  let totalSize = 0
  let skipped = 0
  for (const entry of parsed.entries) {
    throwIfAborted(info.signal)
    if (entry.type === 'symlink' || entry.type === 'other') {
      skipped += 1
      continue
    }
    let safe
    try {
      safe = safeEntryName(entry.name)
    } catch (error) {
      throw translateArchiveError(error)
    }
    if (safe === '') continue
    if (entry.type === 'file') {
      totalSize += Number.isFinite(entry.size) ? entry.size : 0
      if (totalSize > ARCHIVE_LIMITS.maxExtractBytes) {
        throw fail(413, 'archive-too-large', `The extracted content would exceed ${ARCHIVE_LIMITS.maxExtractBytes} bytes.`)
      }
    }
    plan.push({ entry, safe })
  }

  const destResolved = await resolveInside(ctx, info.root, destRel, info.signal)
  const destHost = hostPathFor(ctx, destResolved.target)
  const parentResolved = await resolveInside(ctx, info.root, destParent, info.signal)
  const parentHost = hostPathFor(ctx, parentResolved.target)

  const tempHost = joinPath(parentHost, '.wfm-extract-' + randomBytes(6).toString('hex'))
  throwIfAborted(info.signal)
  try {
    await mkdirNode(tempHost)
  } catch (error) {
    throw hostFailure(error, destRel)
  }

  let fileCount = 0
  let directoryCount = 0
  let extractedBytes = 0
  try {
    for (const { entry, safe } of plan) {
      throwIfAborted(info.signal)
      const entryHost = joinPath(tempHost, ...safe.split('/'))
      if (entry.type === 'directory') {
        await mkdirNode(entryHost, { recursive: true })
        if (!IS_WINDOWS && entry.mode) {
          try {
            await chmodNode(entryHost, entry.mode & 0o777)
          } catch {
            // Permissions are best-effort on filesystems that cannot set modes.
          }
        }
        directoryCount += 1
        continue
      }
      const remaining = Math.max(1, ARCHIVE_LIMITS.maxExtractBytes - extractedBytes)
      const data = await readArchiveEntry(buffer, parsed.format, entry, remaining, info.signal)
      extractedBytes += data.length
      if (extractedBytes > ARCHIVE_LIMITS.maxExtractBytes) {
        throw fail(413, 'archive-too-large', `The extracted content would exceed ${ARCHIVE_LIMITS.maxExtractBytes} bytes.`)
      }
      await mkdirNode(dirnamePath(entryHost), { recursive: true })
      const entryTarget = await ctx.fs.resolve(entryHost, info.signal ? { signal: info.signal } : undefined)
      await ctx.fs.writeBytes(entryTarget, data, undefined, info.signal, policy)
      if (!IS_WINDOWS && entry.mode) {
        try {
          await chmodNode(entryHost, entry.mode & 0o777)
        } catch {
          // Permissions are best-effort on filesystems that cannot set modes.
        }
      }
      fileCount += 1
    }
    throwIfAborted(info.signal)
    if (existing) {
      await rmNode(destHost, { recursive: true, force: false })
    }
    await renameNode(tempHost, destHost)
  } catch (error) {
    try {
      await rmNode(tempHost, { recursive: true, force: true })
    } catch {
      // The temporary folder is best-effort cleanup.
    }
    if (info.signal && info.signal.aborted) {
      throw info.signal.reason instanceof Error ? info.signal.reason : new Error('The operation was aborted.')
    }
    if (error && typeof error.code === 'string' && error.code.startsWith('archive-')) {
      throw translateArchiveError(error)
    }
    throw hostFailure(error, destRel)
  }
  return {
    root: info.root,
    path: rel,
    dest: destRel,
    format: parsed.format,
    files: fileCount,
    directories: directoryCount,
    skipped,
  }
}

function defaultArchiveOutput(root, sourceRel) {
  if (sourceRel === '') {
    return (basenamePath(root) || 'workspace') + '.zip'
  }
  const parent = parentOf(sourceRel)
  const base = baseNameOf(sourceRel)
  return (parent === '' ? '' : parent + '/') + base + '.zip'
}

function resolveArchiveFormat(input, outputRel) {
  let format = input.format
  if (format === undefined || format === null || format === '') {
    format = detectArchiveFormat(outputRel, null)
    if (format === null) format = 'zip'
  }
  if (format !== 'zip' && format !== 'tar' && format !== 'tar.gz') {
    throw fail(400, 'archive-unsupported', 'format must be "zip", "tar", or "tar.gz".')
  }
  return format
}

async function archiveCreate(ctx, info, input) {
  return withArchiveSlot(info.signal, () => archiveCreateImpl(ctx, info, input))
}

async function archiveCreateImpl(ctx, info, input) {
  const multi = Array.isArray(input.paths)
  const baseRel = normalizeRel(input.base, true)
  let requested
  if (multi) {
    if (input.paths.length === 0) throw fail(400, 'bad-request', 'Choose at least one item to compress.')
    if (input.paths.length > 500) throw fail(400, 'bad-request', 'Too many items were selected.')
    requested = []
    const seen = new Set()
    for (const raw of input.paths) {
      if (typeof raw !== 'string') throw fail(400, 'bad-path', 'Path must be a string.')
      const relative = normalizeRel(raw, false)
      const rel = baseRel === '' ? relative : normalizeRel(baseRel + '/' + relative, false)
      if (seen.has(rel)) continue
      seen.add(rel)
      requested.push({ rel, archiveName: relative })
    }
  } else {
    const sourceRel = normalizeRel(input.path, true)
    const archiveName = sourceRel === '' ? (basenamePath(info.root) || 'workspace') : baseNameOf(sourceRel)
    requested = [{ rel: sourceRel, archiveName }]
  }

  const sources = []
  for (const item of requested) {
    throwIfAborted(info.signal)
    const stat = await lexicalInfo(ctx, info.root, item.rel, info.signal)
    if (!stat) throw fail(404, 'not-found', `Entry not found: ${item.rel || '/'}`)
    if (stat.type !== 'file' && stat.type !== 'directory') {
      throw fail(400, 'unsupported-entry', 'Only regular files and folders can be compressed.')
    }
    const resolved = await resolveInside(ctx, info.root, item.rel, info.signal)
    sources.push({ ...item, type: stat.type, target: resolved.target })
  }
  sources.sort((left, right) => left.rel.split('/').length - right.rel.split('/').length)
  const kept = []
  for (const source of sources) {
    const covered = kept.some((item) => item.type === 'directory'
      && (source.rel === item.rel || source.rel.startsWith(item.rel === '' ? '' : item.rel + '/')))
    if (!covered) kept.push(source)
  }

  let outputRel
  if (input.output !== undefined && input.output !== null && input.output !== '') {
    outputRel = normalizeRel(input.output, false)
  } else if (multi) {
    outputRel = normalizeRel(baseRel === '' ? 'archive.zip' : baseRel + '/archive.zip', false)
  } else {
    outputRel = defaultArchiveOutput(info.root, kept[0].rel)
  }
  if (kept.some((item) => item.rel === outputRel)) {
    throw fail(409, 'already-exists', 'The archive cannot replace its source.')
  }
  const format = resolveArchiveFormat(input, outputRel)
  await requireExistingParent(ctx, info.root, outputRel, info.signal)

  const existingOutput = await lexicalInfo(ctx, info.root, outputRel, info.signal)
  const overwrite = input.overwrite === true
  if (existingOutput && !overwrite) {
    throw fail(409, 'already-exists', `"${outputRel}" already exists.`)
  }
  if (existingOutput && existingOutput.type !== 'file') {
    throw fail(409, 'is-directory', `"${outputRel}" is a folder.`)
  }

  const policy = policyFor(ctx, info)
  assertWritable(policy)

  const { target: outputTarget } = await resolveInside(ctx, info.root, outputRel, info.signal)

  const entries = []
  let totalBytes = 0

  const addEntry = async (rel, archiveName, type, target) => {
    throwIfAborted(info.signal)
    if (entries.length >= ARCHIVE_LIMITS.maxEntries) {
      throw fail(413, 'archive-too-large', `An archive may contain at most ${ARCHIVE_LIMITS.maxEntries} entries.`)
    }
    if (type === 'directory') {
      entries.push({ name: archiveName, type: 'directory' })
      return
    }
    let data
    try {
      data = Buffer.from(await ctx.fs.readBytes(target, info.signal, ARCHIVE_LIMITS.maxCreateBytes))
    } catch (error) {
      if (error && error.code === 'FS_TOO_LARGE') {
        throw fail(413, 'archive-too-large', `"${rel}" is too large to compress.`)
      }
      throw error
    }
    totalBytes += data.length
    if (totalBytes > ARCHIVE_LIMITS.maxCreateBytes) {
      throw fail(413, 'archive-too-large', `The content is larger than ${ARCHIVE_LIMITS.maxCreateBytes} bytes.`)
    }
    entries.push({ name: archiveName, type: 'file', data })
  }

  const walk = async (rel, archiveName, target) => {
    throwIfAborted(info.signal)
    const children = await ctx.fs.listDir(target, info.signal)
    for (const child of children) {
      throwIfAborted(info.signal)
      const childRel = rel === '' ? child.name : rel + '/' + child.name
      if (childRel === outputRel) continue
      const childInfo = await ctx.fs.lstat(childRel, { cwd: info.root }, info.signal)
      if (!childInfo || childInfo.type === 'symlink') continue
      const childArchiveName = archiveName + '/' + child.name
      if (childInfo.type === 'directory') {
        await addEntry(childRel, childArchiveName, 'directory', child.target)
        await walk(childRel, childArchiveName, child.target)
      } else if (childInfo.type === 'file') {
        await addEntry(childRel, childArchiveName, 'file', child.target)
      }
    }
  }

  for (const source of kept) {
    throwIfAborted(info.signal)
    if (source.type === 'directory') {
      if (entries.length >= ARCHIVE_LIMITS.maxEntries) {
        throw fail(413, 'archive-too-large', `An archive may contain at most ${ARCHIVE_LIMITS.maxEntries} entries.`)
      }
      entries.push({ name: source.archiveName, type: 'directory' })
      await walk(source.rel, source.archiveName, source.target)
    } else {
      await addEntry(source.rel, source.archiveName, 'file', source.target)
    }
  }

  let buffer
  try {
    if (format === 'zip') buffer = await createZip(entries, info.signal)
    else if (format === 'tar') buffer = await createTar(entries, info.signal)
    else buffer = await createTarGz(entries, info.signal)
  } catch (error) {
    throw translateArchiveError(error)
  }

  const expected = overwrite ? undefined : { kind: 'createIfAbsent' }
  try {
    await ctx.fs.writeBytes(outputTarget, buffer, expected, info.signal, policy)
  } catch (error) {
    if (error && (error.code === 'FS_ALREADY_EXISTS' || error.code === 'FS_NOT_OBSERVED')) {
      throw fail(409, 'already-exists', `"${outputRel}" already exists.`)
    }
    throw error
  }
  return {
    root: info.root,
    path: outputRel,
    source: multi ? baseRel : kept[0].rel,
    format,
    count: entries.length,
    bytes: buffer.length,
  }
}

function createTool(ctx) {
  return {
    name: 'workspace_file_manager',
    description:
      'List, read, create, write, create folders, rename, and delete files inside the current session workspace. '
      + 'Also list, extract, and create ZIP / TAR / TAR.GZ archives. '
      + 'All paths are relative to the workspace root; absolute paths and ".." are refused. '
      + 'Use action "workspace" to see the resolved workspace root. "create" refuses an existing path; '
      + '"write" overwrites, optionally guarded by the version returned from "read". '
      + 'Deleting a folder that is not empty requires recursive: true. '
      + '"archive-create" compresses path (default the workspace root) into output (default a .zip beside it), '
      + 'or compresses several selected items with paths relative to base into one output archive; '
      + '"archive-extract" extracts path into dest (default a folder beside the archive named after it); '
      + '"archive-list" lists entries without extracting.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: [
            'workspace', 'list', 'read', 'create', 'write', 'mkdir', 'rename', 'delete',
            'archive-list', 'archive-extract', 'archive-create',
          ],
        },
        dir: {
          type: 'string',
          description: 'Folder for list, relative to the workspace root; omit for the root.',
        },
        path: {
          type: 'string',
          description: 'Workspace-relative file or folder path for read, create, write, mkdir, rename, delete, archive-list, archive-extract, or archive-create (source).',
        },
        paths: {
          type: 'array',
          items: { type: 'string' },
          description: 'For archive-create, several item paths relative to base to include in one archive.',
        },
        base: {
          type: 'string',
          description: 'For archive-create with paths, the folder those paths are relative to (default the workspace root).',
        },
        name: {
          type: 'string',
          description: 'New name in the same folder for rename.',
        },
        content: {
          type: 'string',
          description: 'Complete UTF-8 text content for create or write.',
        },
        version: {
          type: 'string',
          description: 'Version returned by read; for write, refuse to overwrite a file that changed since that read.',
        },
        recursive: {
          type: 'boolean',
          description: 'Delete a folder together with all of its contents.',
        },
        dest: {
          type: 'string',
          description: 'Destination folder for archive-extract, relative to the workspace root; defaults to a folder beside the archive named after it.',
        },
        output: {
          type: 'string',
          description: 'Output archive path for archive-create, relative to the workspace root; defaults to a .zip beside the source.',
        },
        format: {
          type: 'string',
          enum: ['zip', 'tar', 'tar.gz'],
          description: 'Archive format for archive-create; derived from the output extension when omitted.',
        },
        overwrite: {
          type: 'boolean',
          description: 'Allow archive-extract to replace an existing folder or archive-create to replace an existing archive.',
        },
      },
      required: ['action'],
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          root: { type: 'string' },
          source: { type: 'string' },
          dir: { type: 'string' },
          path: { type: 'string' },
          from: { type: 'string' },
          to: { type: 'string' },
          type: { type: 'string' },
          content: { type: 'string' },
          size: { type: 'number' },
          bytes: { type: 'number' },
          operation: { type: 'string' },
          version: { type: 'string' },
          format: { type: 'string' },
          dest: { type: 'string' },
          files: { type: 'number' },
          directories: { type: 'number' },
          skipped: { type: 'number' },
          totalSize: { type: 'number' },
          count: { type: 'number' },
          entries: { type: 'array', items: { type: 'object', additionalProperties: true } },
        },
      },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    async execute(args, exec) {
      const session = exec && exec.agent ? exec.agent.session : undefined
      if (!session) throw new Error('workspace_file_manager requires a session.')
      const input = { ...(args || {}) }
      delete input.workspaceId
      delete input.sessionId
      return runOperation(ctx, input, { session, signal: exec.signal })
    },
  }
}
