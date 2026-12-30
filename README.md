# 审稿人二号 · DCIM Reviewer 1.0

把一段 SRAM DCIM 设计主张拆成可追问的条件、对照实验和答辩记录。离线规则预审、文献检索、五轮答辩和导出可独立运行。

## 第一次用

1. 解压后双击 `审稿人二号.cmd`，或打开 `release/审稿人二号/审稿人二号.exe`。请保留同目录的 `Runtime`。完整版随附 `Model`。
2. 在「创新预审」写明触发条件、原有时序、具体改动和预期收益。正文最多 8000 字符，Ctrl + Enter 开始预审。在「机制拆解」增删匹配机制，再打开「验证计划」核对指标和结论边界。
3. 点击「模拟答辩」逐项回答。保存预审时会冻结当时的评审文本。导出支持 Markdown、PDF、可恢复 JSON 和 BibTeX。引用前请核实原出版记录、作者次序及页码。
4. 从「导入」打开 `release/审稿人二号/示例` 中的 01，查看含合成零值窗口实验的评审。02 是可附到其他稿件的独立实验附件。只在明确接受后才会更改稿件。

## 文献和隐私

- 公开书目只保留出版编号、题名、年份、来源、场次、DOI 和可用作者。会议、期刊版本分别列出。题名命中只提供候选对照。请阅读原文核实具体图页、技术机制和测试条件，不能用本库证明首创性。
- 「文献库」可手录笔记或导入本人有权使用的 PDF。单篇上限 49 MiB、150 页。PDF 副本和文本只保存在本机。扫描件可手工录入，未提供 OCR。主动点击出版链接时才会打开外部浏览器。
- 「设置 → 导入阅读笔记」可手选 1.0 的 `library.json`，上限 16 MiB。先显示新增数量，再确认导入。保留个人条目，跳过重复编号，不读取关联路径和原文。确认后的笔记可在「我的文献」筛选和移除。
- 桌面数据位于 `%LOCALAPPDATA%\DCIMReviewer\WebView`，浏览器版使用自身来源下的 `dcim-reviewer-1`。启动时不会读取其他版本的存储。使用「导入」恢复 `dcim.reviewer/1`，在设置中合并 `dcim.reviewer.workspace/1`。工作区备份包括稿件、答辩、附件、个人笔记和提取文本，PDF 二进制原件请另行保管。
- 本机追问只在主动点击后启动，读取原稿、验证条件和有限摘述，完成后释放进程。生成内容供复核，不作证据。无模型时仍可使用规则预审和答辩。

## 双向交换文件

两款应用可以在不同的电脑上运行。导出的 JSON 由你选择保存位置和传输方式，软件不启动其他应用、不共享数据库。

| 步骤 | 操作 |
| --- | --- |
| 生成任务 | 审稿人二号 → 创新预审 → 验证计划 → 导出双生任务 |
| 执行任务 | 双生 → 实验记录 → 导入审稿任务 → 核对参数 → 生成对照 |
| 交回结果 | 双生 → 仿真回读 → 导出评审附件。未导入测量也可导出逻辑实验 |
| 接收与复算 | 审稿人二号 → 导入 → 附到当前稿件 → 验证计划 → 导出复算任务。双生导入后选「恢复向量」 |

文件标识 `dcim.exchange/1`。`from` 与 `to` 取 `review` 或 `twins`，`payload` 采用 1.0 的任务或附件字段。带向量的文件还包含 `id`，接收端验证编号、矩阵、目标、回读侧别与拍次，依据向量重新计算摘要。编号用于检查一致性，不能证明来源真实。导入也接受显式提供的旧版 `{token,payload}` 项。审稿人二号可直接打开 `dcim.twins/1` 实验文件。互导文件可能包含标题、原稿前 600 字符、验证计划、权重、向量及回读，请按项目保密要求处理。

## 可选本机模型

默认打包为 Lite。Full 使用 [Qwen3-4B-Instruct-2507](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507)、[固定版本的 Q4_K_M GGUF](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/tree/a06e946bb6b655725eafa393f4a9745d460374c9) 和 [llama.cpp b13805](https://github.com/ggml-org/llama.cpp/releases/tag/b13805)。构建脚本从这些来源取得组件和许可证，对照固定 SHA-256 验证。请遵守随包的许可。推理在本机执行，设置里可改用 CPU。

- 联网构建完整包运行 `npm run package:full`。仅生成本机可运行目录可用 `npm run desktop:full`。
- 已合法取得相同权重时，先运行 `npm run model -- --model ".\local\models\Qwen3-4B-Instruct-2507-Q4_K_M.gguf"`。脚本从指定位置复制权重，所缺运行库和许可证会单独下载。
- 已备齐离线组件时，使用 `npm run model -- --from ".\local\offline\inference" --sdk ".\local\offline\webview.zip"`。目录需包含 `review.gguf`、`llama.zip`、`llama-LICENSE.txt` 和 `qwen-LICENSE.txt`，版本与文件指纹见 `scripts/fetch-desktop.mjs`。完成任一本地导入后运行 `npm run desktop:full`。
- 只接受上述指定版本，已有缓存优先，校验失败会停止。权重约 2.50 GB，请为缓存、运行目录和打包输出分别预留空间。Lite ZIP 会排除整个 Model 目录，即使之前打过 Full 包。现有运行目录会保留已经装好的模型。

## 从源码构建

独立仓库，所有运行源码随本项目提供。使用 Node.js 22.18 以上和 npm。Windows x64 桌面构建使用系统 .NET Framework 4.8、PowerShell 5.1、curl.exe 与 Edge WebView2 Runtime。生成图标及浏览器测试需要 Edge 或已安装的 Playwright Chromium。首次构建会获取锁定的依赖及来自 NuGet 的 WebView2 SDK 1.0.4402.50，校验 SDK 指纹后才用于编译。

```powershell
npm ci
npm run build
npm test
npm run test:ui
npm run desktop
npm run test:win
npm run bundle
```

- `npm run dev` 在 `http://127.0.0.1:5202/` 启动开发版。`npm run preview` 预览刚构建的前端。
- `npm run package` 依次桌面构建和打包，在 `release` 下生成 ZIP 与 SHA-256 校验文件。解压后双击 `审稿人二号.cmd`。桌面程序启动后不需要 Node.js。
- `npm run test:win` 经根目录 CMD 启动真实 EXE，自检用临时 WebView 配置，结果放在 `.cache/qa`。浏览器测试另用独立配置。完整模型安装后，可用 `npm run test:win -- --model` 验证一次实际生成。
- 本地已有同版本 SDK 时，可先运行 `npm run fetch:desktop -- --sdk ".\local\offline\webview.zip"`。执行 `npm ci` 仍需 npm 包缓存或网络。

## 提交边界

只提交源码、依赖锁、测试和分发所需的公开资源。`node_modules`、`.cache`、`dist`、`release` 和可选模型均为本地产物。私人研究记录、测量、PDK、DUT、论文全文、密钥和项目备份请放在仓库外。桌面发布包附第三方依赖许可。发布源码或传输实验材料前请按项目权限复查内容。
