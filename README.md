# 折页 Foldmark

折页是一款 Windows 本地 Markdown 编辑阅读器，支持编辑、实时分栏和专注阅读。下载 Windows x64 压缩包，完整解压到一个目录，双击 `Foldmark.exe` 启动。也可以把 Markdown 文件拖到窗口或程序图标上。[下载最新版本](https://github.com/kiloligh/Foldmark/releases/latest)

## 界面预览

**我的书架。** 桌面版 1.2 启动后显示当前工作区的文稿。可以点击书封、按文件名或标题搜索、切换列表，也可以只看加过书签的文稿。

![Windows 桌面应用的书架，显示四份示例文稿](docs/images/shelf.png)

**阅读台。** 打开普通 Markdown 即可阅读。宽屏右侧提供可拖动的全文缩览和章节目录，书页右上角可以添加书签。

![Windows 桌面应用打开普通笔记后的排版与目录](docs/images/reading.png)

**深色分栏。** 左侧编辑 Markdown，右侧同步显示代码、公式和表格。

![Windows 上的折页分栏视图，左侧是 Markdown 源码，右侧是代码与公式的排版](docs/images/split.png)

### 离线 HTML 预览

在浏览器中打开 [preview/index.html](preview/index.html) 即可进入「我的书架」。点击封面进入阅读台，或用「打开文稿」载入自己的 Markdown。文库可按书名或文件名搜索，也可切到列表或只看书签。用「打开文件夹」可一并读入相对路径图片。阅读台支持分栏编辑，按 Ctrl+S 可导出修改后的文稿。

![浏览器中的折页书架，四份公开示例文稿按彩色书封排列，底部可导入 Markdown 文件或文件夹](docs/images/html-preview.png)

## 使用

点击书架底部的「打开文件夹」切换工作区，或拖入文件直接阅读。在阅读台按 F8 可进入或退出专注模式。Ctrl+S 保存，Ctrl+Shift+S 另存为，Ctrl+F 查找，Ctrl+H 替换。更多菜单可打印或保存为 PDF。设置内可调整字号、切换浅色或深色。

首次启动时可以点击「跳过动画」或按 Esc 进入工作区。再次启动直接显示书架，从文件管理器打开 Markdown 则直接进入阅读台。有未保存的草稿需要恢复时，会先显示草稿。切换文稿、视图或侧栏时有短过渡，开启系统的「减少动态效果」会关闭这些动画。

支持标题大纲、GFM 表格、任务清单、代码高亮、KaTeX 公式及相对路径图片。同目录 Markdown 链接可直接跳转。工作区列表包含子目录。网络图片需要联网。文稿直接保存在所选目录。本机偏好和崩溃恢复草稿保存在 %LOCALAPPDATA%\Foldmark 中。手动保存保留原文件编码和主要换行方式。单文稿大小上限 16 MB。

## MCP

点击顶栏的「MCP 工具」图标可查看当前工作区的 stdio 配置。将其复制到 MCP 客户端后，由客户端独立启动服务，桌面窗口可以关闭。

- `list_documents` 列出或按文件名筛选文稿，支持分页。
- `read_document` 返回内容与 revision。
- `write_document` 创建或保存文稿。新建用 revision 为 new，更新请传读取时返回的版本指纹。路径相对于工作区，父目录须已存在。支持 UTF-8 与 UTF-16。

## GitHub Releases 更新

在「设置 → GitHub 更新」点击「检查更新」，默认使用 `kiloligh/Foldmark`。程序按语义版本号比较最新正式 Release。发现新版本后可查看发布说明、下载更新包并重启安装。更新器替换程序、界面和运行时，保留用户文稿。自建版本可以在设置中指定自己的发布仓库。

发布新版本时，同步更新 package.json、package-lock.json、native/Program.cs、src/mcp.mjs 和 src/update.mjs 中的版本号，在 GitHub 发布对应标签的正式 Release，例如 `v1.1.0`。GitHub Actions 会在 Windows 上从该标签构建，并上传 `Foldmark-win-x64.zip` 和 `.sha256` 文件。需要重新构建同一版本时，可在 Actions 中手动运行 **Build Windows release** 并填写已有标签。

## 开发与构建

需要 Windows x64、x64 版 Node.js 20.19+、.NET Framework 4.7.2+ 和 WebView2 Runtime。在项目目录运行以下命令。

```powershell
npm ci
npm run build
npm run release
```

首次构建从 NuGet 获取固定版本的 WebView2 SDK，并将构建机的 Node.js 运行时复制进程序。构建出的桌面应用和 MCP 均可离线运行。发布包在 `release/`。打包时随附的示例来自 `examples/`，用户工作区保存在独立的「我的文稿」目录。

## 许可证

折页原创代码和示例采用 [MIT 许可证](LICENSE)。Node.js、Microsoft WebView2 和其他第三方组件按各自许可分发，说明随发布包附在 `runtime/`。
