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

### 三个命令

```bash
# 1) AI 整理图层并另存为新 PSD
autopsd rename design.psd -o design.cleaned.psd

# 2) 生成 UI 功能实装规范（Markdown）
autopsd spec design.psd -o design.spec.md
# 或者管道给下游代码生成 AI
autopsd spec design.psd | claude -p "请按上面规范生成 Cocos Prefab 代码"

# 3) 一次性整理 + 生成规范
autopsd auto design.psd --out-psd design.cleaned.psd --out-spec design.spec.md
```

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
- **PSD解析**: ag-psd
- **状态管理**: Zustand
- **打包导出**: JSZip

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
│   │   └── export/         # 资源导出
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
