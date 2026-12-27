# dsh-filemgr

DSH 文件管理器：在侧栏打开浮动面板，浏览、编辑和管理当前工作区文件。

## 功能

- 浏览、预览图片（支持 DSH 原生预览）、新建、重命名、删除、下载文件和文件夹。
- 文本编辑：语法高亮、保存版本校验、未保存确认、会话草稿。
- 压缩包：列出/解压 ZIP、TAR、TAR.GZ；勾选文件或文件夹创建 ZIP。
- Agent 工具 `workspace_file_manager`。

## 使用

点击侧栏「文件管理器」，选择工作区即可。

## 限制

- 文本编辑上限 2 MiB；超过 20 万字符不高亮。
- 写操作和解压需要 Host 本地文件系统。
- 压缩包上限：输入 128 MiB、解压 512 MiB、20000 条目、创建 256 MiB。
- 符号链接不支持重命名/删除；加密 ZIP 不支持解压。
- 工作区级管理，写权限使用部署默认沙箱模式。

## English

DSH file manager: a floating panel to browse, edit, preview images, download, and manage workspace files. Supports file and folder operations, a text editor, ZIP/TAR archives, and the `workspace_file_manager` agent tool.

Limits: 2 MiB text editing; 128 MiB archive input, 512 MiB extracted, 20,000 entries, 256 MiB created; writes and extraction require a host filesystem; encrypted ZIP entries and symlink rename/delete are unsupported; workspace-level writes use the deployment default sandbox mode.
