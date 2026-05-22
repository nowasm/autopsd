# AutoPSD - AI 辅助 PSD 图层重命名

一个基于 Web 的 PSD 工具，集成 AI 分析能力，专注于**图层重命名和合并**两类结构整理操作；调整完成后可另存为新的 PSD 文件。

![AutoPSD Preview](docs/preview.png)

## 功能特性

### 核心功能
- **PSD 解析**: 完整解析 PSD 文件结构，包括图层、组、文本、形状等
- **可视化预览**: 实时预览 PSD 合成效果，支持缩放和拖拽
- **图层管理**: 图层树展示、搜索、重命名、删除等操作
- **AI 智能分析**: 一键提交给 AI 分析，获取重命名 / 合并 / 分组等结构优化建议
- **另存 PSD**: 把修改后的图层结构写回为一个新的 .psd 文件

### AI 集成
- 远程 API: OpenAI / Claude / Gemini / GLM / 豆包 / Kimi / 自定义 OpenAI 兼容
- 本地 CLI: **Claude CLI**（通过 Vite 中间件调用本机 `claude` 命令行，无需 API Key）
- 可自定义系统提示词和用户提示词模板

## 快速开始

### 安装

```bash
# 克隆项目
git clone https://github.com/yourusername/autopsd.git

# 进入目录
cd autopsd

# 安装依赖
npm install

# 启动开发服务器
npm run dev
```

### 使用方法

1. **打开PSD文件**: 拖放PSD文件到预览区域，或点击"打开"按钮选择文件
2. **配置AI**: 点击设置按钮，配置AI服务商和API Key
3. **选择引擎**: 在顶部选择目标游戏引擎
4. **AI分析**: 点击"发送给AI分析"按钮，AI会返回优化建议
5. **应用建议**: 查看建议列表，选择性应用或忽略
6. **导出资源**: 点击导出按钮，选择需要的输出格式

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
