# AutoPSD — AI 辅助 PSD 图层整理 + 实装规范生成

一个 PSD 工具，集成 AI 分析能力，专注于**图层重命名 / 合并**这两类结构整理操作，并能基于设计图 + 图层结构产出可直接喂给「代码生成 AI」的 **UI 功能实装规范**。

提供两种用法：

- **Web UI**（开发体验）：浏览器里上传、可视化预览、AI 分析、逐条审阅建议、另存 PSD。
- **CLI**（自动化 / 集成 / AI Agent 编排）：`autopsd rename / spec / auto`，把整个流程跑成命令，可纳入脚本和 Claude Code 工作流。

![AutoPSD Preview](docs/preview.png)

## 功能特性

### 核心功能
- **PSD 解析**：完整解析 PSD 结构，含图层 / 组 / 文本 / 形状 / 图层样式
- **可视化预览**：实时从图层树重渲（支持投影 / 描边 / 内阴影 / 颜色叠加 / 外发光），缩放拖拽
- **图层管理**：图层树展示、搜索、重命名、删除
- **AI 智能分析**：基于设计图 + 图层结构产出 rename / merge / group 建议，按稳定 id 应用、不受同名兄弟影响
- **真合并**：合并源图层的像素到一张新 canvas，不只是结构上的归并
- **另存 PSD**：保留原图层样式 / 文字 / 矢量 / 蒙版，按用户编辑过的结构重新写出
- **UI 实装规范生成**：八节固定 Markdown（页面用途 / 组件清单 / 交互 / 校验 / 状态流转 / 边界 / UI-UX / 待澄清）

### AI 集成
- 远程 API：OpenAI / Claude / Gemini / GLM / 豆包 / Kimi / 自定义 OpenAI 兼容
- 本地 CLI：**Claude CLI**（直接 spawn 本机 `claude`，无需 API Key；CLI 模式下也走同一份代码）
- 可自定义系统提示词和用户提示词模板

## CLI 用法（推荐用于自动化）

### 安装

```bash
# 全局（推荐）
npm install -g autopsd

# 或者无需安装直接跑
npx autopsd ...

# 或从源码（本仓库内）
npm install
npm run build:cli
node dist-cli/cli.js ...
```

### 命令一览

```bash
# 1) AI 整理图层并另存为新 PSD
autopsd rename design.psd -o design.cleaned.psd

# 2) 生成 UI 功能实装规范（Markdown）
autopsd spec design.psd -o design.spec.md
# 或者管道给下游代码生成 AI
autopsd spec design.psd | claude -p "请按上面规范生成 Cocos Prefab 代码"

# 3) 一次性整理 + 生成规范
autopsd auto design.psd --out-psd design.cleaned.psd --out-spec design.spec.md

# 4) 把 HTML 文件 / URL 转成分层 PSD
autopsd html2psd page.html -o page.psd
autopsd html2psd https://example.com -o example.psd --scale 2
```

### `html2psd`：HTML → 分层 PSD

用无头浏览器（Playwright + chromium）真实渲染 HTML，再遍历 DOM 把页面拆成
**分层** PSD —— 文字层可编辑、背景/渐变/图片是像素层、容器自动分组。图片在
渲染时即被抓取并内联，导出不依赖外部资源。

**本地文件自动起服务**：输入是本地 `.html` 时，会自动以其所在目录起一个临时
静态 HTTP server 再用 `http://127.0.0.1` 打开（结束即关）。这样靠运行时 JS 拉取
同目录 `.jsx`/`.js`/图片的设计稿（React + Babel standalone 等）也能正常渲染 ——
直接 `file://` 打开会被浏览器 CORS 拦掉这些请求。这类「运行时渲染」的页面记得用
`--wait` 等渲染完成，例如 `--wait "#app > *"` 或 `--wait 3000`。

**前置依赖**：首次使用前需下载浏览器内核（约 150MB，一次性）：

```bash
npm i playwright          # 若用源码 / 已随 autopsd 安装则可跳过
npx playwright install chromium
```

| flag | 含义 | 默认 |
| --- | --- | --- |
| `-o, --output <path>` | PSD 输出路径 | `<input>.psd` / 由 URL 推导 |
| `--viewport <WxH>` | 浏览器视口尺寸 | `1440x900` |
| `--scale <n>` | 导出缩放（`2` = @2x） | `1` |
| `--viewport-only` | 只捕获首屏（默认捕获整页 scrollHeight） | off |
| `--wait <ms\|selector>` | 加载后额外等待：毫秒数 或 等某 CSS selector 出现 | (none) |
| `-v, --verbose` | 进度打到 stderr | off |

**已知限制**（MVP，求结构与最终像素，不追 1:1 还原）：

- 矢量被栅格化为像素；`transform` 旋转/3D、`filter` / `backdrop-filter` 无 PSD 对应，会被丢弃。
- 文字层取整段同一字体/字号/颜色，不支持多段内联样式；换行依赖浏览器渲染。
- `overflow` 裁剪暂不生成剪贴蒙版；图层顺序按 DOM 顺序（不完全等价 z-index）。
- 背景渐变支持 `linear-gradient` / `radial-gradient`；conic / 多层叠加等回退为纯色或跳过。
- 画到 `<canvas>` 里、未落到 `<img>`/CSS 背景的内容暂不抓取（后续可加单元素截图兜底）。
- 文字预览像素依赖本机字体；真文字数据已写入，装好字体后在 Photoshop 里正常显示。

### 通用选项

| flag | 含义 | 默认 |
| --- | --- | --- |
| `--provider <name>` | `openai` / `claude` / `claude-cli` / `gemini` / `glm` / `doubao` / `kimi` / `custom` | `claude-cli` |
| `--api-key <key>` | 远程 API key（也可读 `AUTOPSD_API_KEY` 环境变量；`claude-cli` 不需要） | (none) |
| `--api-endpoint <url>` | 覆盖默认 endpoint | provider 默认 |
| `--model <name>` | 模型名 | provider 默认 |
| `--cli-path <path>` | `claude` 可执行文件路径（仅 `--provider claude-cli`） | `claude` |
| `-v, --verbose` | 进度信息打到 stderr | off |

`rename` 还支持 `--dry-run`（只看建议、不写文件）和 `--json`（建议以 JSON 输出到 stdout，便于 Agent 解析）。

### Claude Code 插件

本仓库同时是一个 Claude Code 插件 —— 装好之后 Claude Code 就知道何时调用本工具：

```
/plugin marketplace add yourusername/autopsd
/plugin install autopsd@autopsd
```

之后你只需要说「帮我整理一下 design.psd 然后生成实装文档」，Claude Code 会自动跑 `autopsd auto` 并把产物交给你。插件假设 `autopsd` 已经在 PATH 上。

## Web UI 用法

```bash
# 克隆 + 安装
git clone https://github.com/yourusername/autopsd.git
cd autopsd
npm install

# 启动开发服务器
npm run dev
```

打开浏览器后：

1. **打开 PSD**：拖放或点「打开」选择文件
2. **配置 AI**：右上设置按钮，选 provider + 填 API Key（claude-cli 模式不需要 key）
3. **AI 分析**：点「发送给 AI 分析」生成 rename / merge / group 建议
4. **逐条审阅**：每条建议可单独应用 / 忽略，可批量「应用全部」，也可打开 Diff 模态预览
5. **导出**：「导出」对话框里既能另存新 PSD，也能生成「AI 编码提示词」Markdown

## 技术栈

- **前端框架**: React 18 + TypeScript
- **构建工具**: Vite 5
- **UI样式**: Tailwind CSS
- **PSD解析/写出**: ag-psd
- **状态管理**: Zustand
- **打包导出**: JSZip
- **HTML→PSD**: Playwright（无头 chromium 渲染 + DOM 抽取）

## 项目结构

```
autopsd/
├── src/
│   ├── components/           # React组件
│   │   ├── Layout/          # 布局组件
│   │   ├── PSD/             # PSD相关组件
│   │   ├── AI/              # AI面板组件
│   │   ├── Settings/        # 设置组件
│   │   └── Export/          # 导出组件
│   ├── core/                # 核心逻辑
│   │   ├── psd/            # PSD解析
│   │   ├── ai/             # AI服务
│   │   ├── transform/      # 结构转换
│   │   ├── export/         # 资源导出
│   │   ├── canvas/         # 跨端 canvas 工厂
│   │   └── html/           # HTML → 分层 PSD（capture/layering/paint/text/writer）
│   ├── store/              # 状态管理
│   ├── presets/            # 引擎预设
│   └── styles/             # 样式文件
├── public/
└── package.json
```

## 自定义提示词

你可以在设置中自定义AI提示词，支持以下变量:

| 变量 | 说明 |
|------|------|
| `{{width}}` | PSD 宽度 |
| `{{height}}` | PSD 高度 |
| `{{layerCount}}` | 图层总数 |
| `{{layerTree}}` | 图层树文本表示 |

## 安全说明

- API Key 仅存储在浏览器本地 (localStorage)
- 不会上传到任何服务器
- 所有API调用直接从浏览器发起

## 许可证

MIT License

## 贡献

欢迎提交Issue和Pull Request！
