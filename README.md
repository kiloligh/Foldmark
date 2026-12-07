# 折页 Foldmark

Windows 本地文稿阅读器。可以编辑 Markdown 和 TXT，也可以在同一书架打开 PDF，按原版式翻页阅读。

![折页桌面版的「我的书架」，四份示例文稿以彩色书封排列](docs/images/shelf.png)

## 桌面实机截图

### 阅读普通笔记

打开《把想法写成笔记》后，正文按标题和段落排版。点击右侧目录可跳到对应章节，也可以拖动全文缩览快速定位。

![折页阅读台打开《把想法写成笔记》，右侧显示全文缩览与章节目录](docs/images/reading.png)

### 边写边看图文

《山径观察手记》用一行 Markdown 引用附件目录里的地图。左侧能看到图片路径，右侧就是这张图在正文里的样子。

![浅色分栏中的山径手记，左侧为 Markdown 图片语法，右侧为渲染出的步道地图和图注](docs/images/illustrated-note.png)

### 深色模式下的代码与公式

《语法速查》在深色分栏中展示代码高亮和数学公式，方便对照原文与排版结果。

![深色分栏打开《语法速查》，左侧为源码，右侧为代码与公式预览](docs/images/split.png)

### 阅读 PDF

PDF 按原始页面排版打开。可以用阅读器工具栏跳页、缩放和搜索有文字层的内容。

![折页桌面版打开双页 PDF，显示页码、缩放工具和排版后的中文正文](docs/images/pdf.png)

### 离线 HTML 预览

在浏览器中打开 [preview/index.html](preview/index.html) 即可试用书架和阅读台。用「打开文稿」载入 Markdown、TXT 或 PDF。用「打开文件夹」可一并读入 Markdown 引用的图片。Ctrl+S 将编辑后的文本导出为 UTF-8，或导出 PDF 原文件。PDF 内嵌阅读依赖浏览器自带的 PDF 阅读器。[查看浏览器版截图](docs/images/html-preview.png)

## 使用

从 [GitHub Releases](https://github.com/kiloligh/Foldmark/releases/latest) 下载 Windows x64 压缩包，完整解压后双击 `Foldmark.exe` 启动。也可以把 Markdown、TXT 或 PDF 拖到窗口或程序图标上。

| 文件类型 | 桌面版支持 |
| --- | --- |
| Markdown（`.md`、`.markdown`、`.mdown`、`.mkd`） | 阅读、编辑、分栏预览 |
| 纯文本（`.txt`） | 阅读、编辑、保存。保留缩进、空行和字面符号 |
| PDF（`.pdf`） | 按原版式只读打开，支持多页文档 |


点击书架底部的「打开文件夹」切换工作区，或拖入文件直接阅读。在阅读台按 F8 可进入或退出专注模式。Ctrl+S 保存，Ctrl+Shift+S 另存为，Ctrl+F 查找，Ctrl+H 替换。更多菜单可打印或保存为 PDF。设置内可调整字号、切换浅色或深色。

首次启动时可以点击「跳过动画」或按 Esc 进入工作区。再次启动直接显示书架，从文件管理器打开 Markdown 则直接进入阅读台。有未保存的草稿需要恢复时，会先显示草稿。切换文稿、视图或侧栏时有短过渡，开启系统的「减少动态效果」会关闭这些动画。

支持标题大纲、GFM 表格、任务清单、代码高亮、KaTeX 公式及相对路径图片。同目录 Markdown 链接可直接跳转。工作区列表包含子目录。网络图片需要联网。文稿直接保存在所选目录。本机偏好和崩溃恢复草稿保存在 %LOCALAPPDATA%\Foldmark 中。手动保存保留原文件编码和主要换行方式。Markdown 和 TXT 的大小上限为 16 MB。

## MCP

点击顶栏的「MCP 工具」图标可查看当前工作区的 stdio 配置。将其复制到 MCP 客户端后，由客户端独立启动服务，桌面窗口可以关闭。

- `list_documents` 列出或按文件名筛选文稿，支持分页。
- `read_document` 返回 Markdown、TXT 的文本与 revision，或将 PDF 原文件作为 `application/pdf` 资源返回。MCP 单文件读取上限为 16 MB。
- `write_document` 创建或保存 Markdown 和 TXT。新建用 revision 为 new，更新请传读取时返回的版本指纹。路径相对于工作区，父目录须已存在。支持 UTF-8 与 UTF-16。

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
