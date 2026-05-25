import type { Layer as AgPsdLayer, Psd as AgPsd } from 'ag-psd'

export interface LayerInfo {
  id: string
  name: string
  type: 'group' | 'layer' | 'text' | 'shape'
  visible: boolean
  opacity: number
  blendMode: string
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
  children?: LayerInfo[]
  parent?: LayerInfo
  path: string // Full path like "Background/Header/Logo"
  originalLayer: AgPsdLayer
  thumbnail?: string // Base64 data URL
  selected?: boolean
  expanded?: boolean
}

/**
 * AI 可能建议的 UI 组件标签（仅作语义标记，不与具体引擎耦合）
 */
export type UIComponentTag =
  | 'Node'
  | 'Sprite'
  | 'Label'
  | 'Button'
  | 'Layout'
  | 'ScrollView'
  | 'EditBox'
  | 'Toggle'
  | 'ProgressBar'
  | 'Slider'
  | 'Mask'
  | 'RichText'
  | 'Widget'

// 兼容旧代码：保留 CocosComponentType 别名（部分组件已通过此名引用）
export type CocosComponentType = UIComponentTag

export interface PsdDocument {
  width: number
  height: number
  colorMode: number
  channels: number
  bitsPerChannel: number
  layers: LayerInfo[]
  originalPsd: AgPsd
  compositeImage?: string // Base64 data URL of composite
  /** Composite image 的实际像素尺寸（可能与文档尺寸不同） */
  compositeImageSize?: { width: number; height: number }
  fileName: string
}

export interface ExportOptions {
  /** 输出 PSD 文件名前缀（去掉 .psd 后缀） */
  outputPrefix: string
}

export interface TransformOperation {
  type: 'rename' | 'merge' | 'move' | 'delete' | 'group' | 'ungroup' | 'visibility'
  targetPath: string
  params: Record<string, unknown>
}

export interface AISuggestion {
  id: string
  type: 'rename' | 'merge' | 'move' | 'delete' | 'group' | 'component'
  target: string
  action: Record<string, unknown>
  reason: string
  /** AI 置信度 0-1 */
  confidence?: number
  /** 建议的组件类型 (用于 component 类型建议) */
  suggestComponent?: CocosComponentType
  /** 解析后的目标图层 id —— 生成建议时一次性解析，应用时按 id 操作（路径会随重命名失效） */
  targetId?: string
  /** merge / group: 解析后待处理的图层 id 列表 */
  mergeIds?: string[]
  /** move: 解析后的目标父组 id（空串表示根级） */
  moveToId?: string
  applied?: boolean
  ignored?: boolean
}
