# AutoPSD - AI智能PSD转换器

一个基于Web的PSD转换工具，集成AI能力分析和调整PSD层级结构，支持多种游戏引擎和AI服务，提供完整的资源导出功能。

![AutoPSD Preview](docs/preview.png)

## 功能特性

### 核心功能
- **PSD解析**: 完整解析PSD文件结构，包括图层、组、文本、形状等
- **可视化预览**: 实时预览PSD合成效果，支持缩放和拖拽
- **图层管理**: 图层树展示、搜索、重命名、删除等操作
- **AI智能分析**: 一键提交给AI分析，获取层级优化建议

### AI集成
- 支持 **OpenAI** (GPT-4o, GPT-4, GPT-3.5)
- 支持 **Claude** (Claude 3.5 Sonnet, Claude 3 Opus)
- 支持 **自定义API** (兼容OpenAI格式)
- 可自定义系统提示词和用户提示词模板

### 游戏引擎预设
- **Unity** (UGUI/FairyGUI)
- **Cocos Creator**
- **Egret / 白鹭引擎**
- **LayaAir**
- 自定义引擎规则

### 导出功能
- 导出调整后的 **PSD文件**
- 导出各图层 **PNG图片** (支持裁剪透明像素)
- 生成 **布局JSON** (包含位置、尺寸信息)
- 生成 **预览HTML** (可在浏览器中查看)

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
| `{{engine}}` | 当前选择的引擎名称 |
| `{{width}}` | PSD宽度 |
| `{{height}}` | PSD高度 |
| `{{layerCount}}` | 图层总数 |
| `{{layerTree}}` | 图层树文本表示 |
| `{{engineRules}}` | 当前引擎的命名规则 |

## 安全说明

- API Key 仅存储在浏览器本地 (localStorage)
- 不会上传到任何服务器
- 所有API调用直接从浏览器发起

## 许可证

MIT License

## 贡献

欢迎提交Issue和Pull Request！
