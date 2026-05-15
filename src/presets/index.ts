import type { GameEngine } from '../store/settingsStore'

export interface EnginePreset {
  id: GameEngine
  displayName: string
  namingRules: string[]
  componentTypes: string[]
  layerPrefixes: Record<string, string>
  exportSettings: {
    preferredFormat: 'png' | 'jpg' | 'webp'
    atlasSupport: boolean
    ninePatchSupport: boolean
  }
}

const unityPreset: EnginePreset = {
  id: 'unity',
  displayName: 'Unity (UGUI/FairyGUI)',
  namingRules: [
    '使用 PascalCase 命名（如 ButtonSubmit, IconGold）',
    '按钮使用 btn_ 前缀或 Button 后缀',
    '图标使用 icon_ 前缀',
    '背景使用 bg_ 前缀',
    '文本组件使用 txt_ 前缀或 Text 后缀',
    '容器/面板使用 Panel 或 Container 后缀',
    '九宫格图片使用 _9slice 后缀',
    'FairyGUI 组件使用 com_ 前缀',
  ],
  componentTypes: [
    'Image - 普通图片显示',
    'RawImage - 非图集图片',
    'Button - 按钮组件',
    'Text/TextMeshPro - 文本显示',
    'Panel - 容器面板',
    'ScrollView - 滚动视图',
    'Toggle - 开关组件',
    'Slider - 滑动条',
    'InputField - 输入框',
  ],
  layerPrefixes: {
    button: 'btn_',
    icon: 'icon_',
    background: 'bg_',
    text: 'txt_',
    panel: 'pnl_',
  },
  exportSettings: {
    preferredFormat: 'png',
    atlasSupport: true,
    ninePatchSupport: true,
  },
}

const cocosPreset: EnginePreset = {
  id: 'cocos',
  displayName: 'Cocos Creator',
  namingRules: [
    '使用 camelCase 命名（如 btnSubmit, iconGold）',
    '节点名避免特殊字符和空格',
    '按钮节点使用 btn 前缀',
    '精灵节点使用 sp 前缀',
    '标签节点使用 lb 前缀',
    '布局节点使用 layout 前缀',
    '预制体使用有意义的名称，避免数字后缀',
  ],
  componentTypes: [
    'Sprite - 精灵组件',
    'Label - 文本标签',
    'Button - 按钮组件',
    'Layout - 布局组件',
    'ScrollView - 滚动视图',
    'EditBox - 输入框',
    'Toggle - 开关',
    'ProgressBar - 进度条',
    'Slider - 滑动条',
  ],
  layerPrefixes: {
    button: 'btn',
    sprite: 'sp',
    label: 'lb',
    layout: 'layout',
    node: 'nd',
  },
  exportSettings: {
    preferredFormat: 'png',
    atlasSupport: true,
    ninePatchSupport: true,
  },
}

const egretPreset: EnginePreset = {
  id: 'egret',
  displayName: 'Egret / 白鹭引擎',
  namingRules: [
    '使用 camelCase 命名',
    '组件类使用 Eui 前缀（EuiButton, EuiLabel）',
    '皮肤类使用 Skin 后缀',
    '图片资源使用下划线分隔（bg_main, btn_confirm）',
    '避免使用中文命名',
    '分组使用 Group 后缀',
  ],
  componentTypes: [
    'eui.Image - 图片组件',
    'eui.Label - 文本标签',
    'eui.Button - 按钮',
    'eui.Group - 容器组',
    'eui.Scroller - 滚动容器',
    'eui.List - 列表组件',
    'eui.ProgressBar - 进度条',
    'eui.CheckBox - 复选框',
  ],
  layerPrefixes: {
    button: 'btn_',
    image: 'img_',
    label: 'lb_',
    group: 'grp_',
    background: 'bg_',
  },
  exportSettings: {
    preferredFormat: 'png',
    atlasSupport: true,
    ninePatchSupport: true,
  },
}

const layaPreset: EnginePreset = {
  id: 'laya',
  displayName: 'LayaAir',
  namingRules: [
    '使用 camelCase 或 PascalCase 命名',
    '图片使用 img 前缀',
    '按钮使用 btn 前缀',
    '文本使用 txt 或 label 前缀',
    '面板使用 panel 前缀',
    '九宫格图片命名需包含 $9grid',
    '运行时类使用有意义的英文名称',
  ],
  componentTypes: [
    'Image - 图片显示',
    'Button - 按钮组件',
    'Label - 文本标签',
    'TextInput - 输入框',
    'Panel - 面板容器',
    'List - 列表组件',
    'Tab - 标签页',
    'ProgressBar - 进度条',
    'Slider - 滑动条',
  ],
  layerPrefixes: {
    button: 'btn',
    image: 'img',
    text: 'txt',
    panel: 'panel',
    list: 'list',
  },
  exportSettings: {
    preferredFormat: 'png',
    atlasSupport: true,
    ninePatchSupport: true,
  },
}

const customPreset: EnginePreset = {
  id: 'custom',
  displayName: '自定义',
  namingRules: [
    '根据项目规范自定义命名规则',
  ],
  componentTypes: [
    '请在提示词中指定组件类型',
  ],
  layerPrefixes: {},
  exportSettings: {
    preferredFormat: 'png',
    atlasSupport: false,
    ninePatchSupport: false,
  },
}

const presets: Record<GameEngine, EnginePreset> = {
  unity: unityPreset,
  cocos: cocosPreset,
  egret: egretPreset,
  laya: layaPreset,
  custom: customPreset,
}

export function getEnginePreset(engine: GameEngine): EnginePreset {
  return presets[engine] || customPreset
}

export function getAllPresets(): EnginePreset[] {
  return Object.values(presets)
}
