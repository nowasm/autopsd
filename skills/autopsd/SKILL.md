---
name: autopsd
description: Clean up the layer structure of a `.psd` file with AI (rename / merge / group) and/or generate a Markdown「UI 功能实装规范」that another code-generation AI can directly consume. Use this skill whenever the user asks to "整理 PSD 图层 / 重命名图层 / 把 PSD 拆成 UI 组件 / 生成 PSD 的实装文档 / 把 PSD 喂给 AI 写代码 / clean up PSD layers / generate UI spec from PSD"; also when the user shares a `.psd` path and the next step is making it engineering-friendly or producing code-gen input.
---

# autopsd — PSD 图层整理 + UI 实装规范生成

`autopsd` 是一个 CLI（也有同源的 Web UI），把 PSD 设计稿丢进去，让 AI 帮忙：
1. **整理图层**：通用中文名 / 拼音名 / 「矢量智能对象」改成全局唯一的 snake_case 英文工程名；视觉上属于同一元素的装饰图层合并为一个 Sprite；同结构兄弟归到一个分组。产出**新的 `.psd`**。
2. **生成实装规范**：基于 UI 设计图 + 整理后的图层结构，推断界面用途、每个交互元素的行为、UI/UX 规则，输出一份 Markdown，可直接作为「代码生成 AI」的输入做实装。

## 何时调用

立刻用本技能的场景：
- 用户给了 `.psd` 文件路径并希望「整理图层结构 / 改名字 / 拆 UI 组件」
- 用户说「这个 PSD 帮我生成实装文档 / Cocos prefab 拆分 / 写代码前的需求文档」
- 用户提到 autopsd / 「PSD AI 整理」/ 「PSD 实装提示词」

不适用：
- 把 PSD 渲染为单张 PNG / JPG（普通图像转换工具就够了）
- 不通过 AI、只想编辑图层（Photoshop 本体即可）
- 用户只想看 PSD 内部结构（用 `ag-psd` 解析就行，不需要 AI）

## 先决条件

1. **Node ≥ 20**：`node --version`
2. **`autopsd` 已安装**：
   ```bash
   # 全局安装（推荐）
   npm install -g autopsd
   # 本地调试时
   npx autopsd ...
   ```
3. **AI 后端选好了**：
   - `--provider claude-cli`（默认，走本地登录的 `claude` 命令行，无需 API Key）
   - 或 OpenAI / Claude API / Gemini / GLM / 豆包 / Kimi —— 通过 `--api-key` 或 `AUTOPSD_API_KEY` 传 key
4. **真的有一份 `.psd` 文件**。如果用户给的是 Figma URL / Sketch / xd，先停下来让他们导出 PSD。

## 三个命令

| 命令 | 用途 | 默认输出 |
| --- | --- | --- |
| `autopsd rename <input.psd>` | AI 分析并应用 rename / merge / group | `<input>.cleaned.psd` |
| `autopsd spec <input.psd>` | 生成 UI 功能实装规范 Markdown | stdout（或 `-o spec.md`） |
| `autopsd auto <input.psd>` | 先整理图层、再基于整理后的 PSD 生成规范 | `<input>.cleaned.psd` + `<input>.spec.md` |

所有命令通用选项：

| flag | 含义 | 默认 |
| --- | --- | --- |
| `--provider <name>` | `openai` / `claude` / `claude-cli` / `gemini` / `glm` / `doubao` / `kimi` / `custom` | `claude-cli` |
| `--api-key <key>` | 远程 API key（环境变量 `AUTOPSD_API_KEY` 同效；`claude-cli` 不用） | (none) |
| `--api-endpoint <url>` | 覆盖默认 endpoint（custom provider 必填） | provider 默认 |
| `--model <name>` | 模型名 | provider 默认 |
| `--cli-path <path>` | `claude` 可执行文件路径（仅 `--provider claude-cli` 用到） | `claude` |
| `-v, --verbose` | 把进度信息打到 stderr | off |

`rename` 专属：
| flag | 含义 |
| --- | --- |
| `-o, --output <path>` | 输出 PSD 路径 |
| `--dry-run` | 只打印建议、不写文件 |
| `--json` | 把建议以 JSON 输出到 stdout（dry-run / 写文件后都可叠加，便于 Agent 解析） |

## 典型用法

### 1. 用户给了 .psd，想要整理 + 实装文档

```bash
autopsd auto chat_panel.psd --out-psd chat_panel.cleaned.psd --out-spec chat_panel.spec.md
```

完成后告诉用户两份产物在哪：
- `chat_panel.cleaned.psd`：可以直接拖进 Photoshop / Figma / 资源管线
- `chat_panel.spec.md`：把它喂给 Claude / Cursor / Copilot 就能直接写代码

### 2. 用户只想拿到实装规范

```bash
autopsd spec chat_panel.psd -o chat_panel.spec.md
```

或者管道给下游代码生成 AI：
```bash
autopsd spec chat_panel.psd | claude -p "请按上面规范生成 Cocos Creator Prefab + Component 代码"
```

### 3. 只想看 AI 会怎么改、先不动文件

```bash
autopsd rename chat_panel.psd --dry-run --json
```

返回 JSON：`{ suggestions: [...], componentSuggestions: [...], summary: "..." }`，Agent 可以直接 parse 后展示给用户决策。

### 4. 用户给了 Figma URL

停下来，让用户：
1. 用 Figma 「File → Save local copy」导出 `.fig`，再用 figma 自带的 PSD 导出（或 fig2psd 一类工具）转成 `.psd`
2. 或者重新在 Photoshop 里画好

`autopsd` 不直接吃 `.fig`。

## 常见错误与处置

| 报错 | 原因 | 处置 |
| --- | --- | --- |
| `provider "openai" 需要 API Key` | 没传 key | 用 `--api-key` 或设 `AUTOPSD_API_KEY` |
| `Claude CLI 退出码 N` | 本机没装 / 没登录 `claude` | 让用户跑 `claude login`，或换 `--provider claude` + `--api-key` |
| `Commands are in the form '/command [args]'` | 旧版本的 shell 转义 bug，CLI 已修；如果用户在 web 端遇到提示词重复显示 | 让用户更新到最新版（`npm i -g autopsd@latest`） |
| `AI 返回的格式无法解析` | AI 抽风没产出合法 JSON | 重跑一次；或换更强的模型（`--model claude-sonnet-4-...`） |
| 产物 PSD 文字图层变成像素 | 已修；用户在用老版本 | `npm i -g autopsd@latest` |

## 输出怎么用

- `*.cleaned.psd`：所有图层名已经是 snake_case 工程英文，结构合并好，可直接放进资源管线。AI 仍可能漏改个别图层，最终交付前自己抽查。
- `*.spec.md`：八节固定结构（页面用途 / 组件清单 / 交互行为 / 输入校验 / 状态流转 / 边界情况 / UI-UX 细节 / 待澄清问题）。**组件清单里的名字与 `*.cleaned.psd` 里的图层名一一对应**，所以下游写代码时可以用「图层名 → 代码节点名」直接映射。

## 决策树

1. 用户只想 **整理图层** → `autopsd rename ...`
2. 用户只想 **拿到实装规范** → `autopsd spec ...`
3. 用户想 **两个都要** → `autopsd auto ...`
4. 用户想 **看一眼 AI 会怎么改但先别动文件** → `autopsd rename ... --dry-run --json`
5. 用户想 **批处理一目录的 PSD** → 在 bash / PowerShell 里 for 循环每个文件跑一次
6. 用户给的是 Figma / Sketch → 让他先导出 PSD
