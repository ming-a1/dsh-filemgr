# DSH 工作区文件管理器

在 DSH 侧栏面板列表添加「文件管理器」入口，点击后在当前页面上方打开浮动面板，不切换主面板、不改变浏览器标签标题。

## 功能

- 动态解析所选工作区路径，每次请求实时刷新。
- 浏览文件夹，新建、重命名、删除文件和文件夹。
- 代码编辑器：语法高亮（HTML/XML/SVG、CSS、JS/TS/JSON、Python、Shell、Markdown），支持 `Ctrl/Cmd+S` 保存、未保存离开确认和会话草稿恢复。
- 下载任意文件；查看、解压 ZIP / TAR / TAR.GZ，并可按勾选项目创建 ZIP。
- Agent 工具 `workspace_file_manager`，与界面共用同一套 Host 操作。

## 使用

1. 在 DSH Web 侧栏面板列表点击「文件管理器」。
2. 选择工作区后浏览并管理文件；压缩包顶部可解压，工具栏压缩按钮可勾选要打包的项目。

## 限制

- 文本编辑上限 2 MiB；超过 20 万字符不进行语法高亮。
- 创建、重命名、删除文件和文件夹及解压压缩包需要 Host 本地文件系统。
- 保存时会校验打开文件时的版本；文件在磁盘上发生变化后会拒绝覆盖并提示重新打开。
- 界面以工作区为单位管理文件，写权限使用部署默认沙箱模式，不跟随单个会话的只读设置。
- 压缩包上限：输入 128 MiB、解压后 512 MiB、20000 条目；创建上限 256 MiB。
- 符号链接不支持重命名或删除；加密 ZIP 不支持解压。

---

# DSH workspace file manager

Adds a **File manager** entry to the DSH sidebar panel list. Clicking it opens a floating panel over the current page without switching the main panel or changing the browser tab title.

## Features

- Resolves the selected workspace path dynamically on every request.
- Browses folders and creates, renames, and deletes files and folders.
- Code editor with syntax highlighting (HTML/XML/SVG, CSS, JS/TS/JSON, Python, Shell, Markdown), `Ctrl/Cmd+S` save, discard confirmation, and session draft recovery.
- Downloads any file; lists and extracts ZIP / TAR / TAR.GZ archives, and creates ZIP archives from selected items.
- Includes the `workspace_file_manager` agent tool backed by the same Host operations.

## Usage

1. Click **File manager** in the DSH Web sidebar panel list.
2. Pick a workspace, then browse and manage files. Use the archive header to extract, or the toolbar compress button to select items to pack.

## Limits

- Text editing is capped at 2 MiB; files over 200,000 characters are shown without highlighting.
- File and folder creation, renaming, deletion, and archive extraction require a host-backed filesystem.
- Saving checks the version from when the file was opened; a file changed on disk is not overwritten and asks to reopen.
- The panel manages a workspace as a whole; writes use the deployment default sandbox mode and do not follow an individual session's read-only setting.
- Archive limits: 128 MiB input, 512 MiB extracted, 20,000 entries; 256 MiB per created archive.
- Symlinks cannot be renamed or deleted; encrypted ZIP entries cannot be extracted.
