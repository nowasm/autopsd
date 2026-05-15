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

// ============================================
// IR (Intermediate Representation) Types
// ============================================

/**
 * IR 节点类型 - 语义化的节点分类
 * 用于屏蔽 PSD 的原始细节，提供游戏引擎可理解的语义
 */
export type IRNodeType = 
  | 'container'  // 容器节点 (对应 group)
  | 'image'      // 图片节点 (对应 layer/shape)
  | 'text'       // 文本节点
  | 'button'     // 按钮组件 (AI 识别)
  | 'scroll'     // 滚动视图 (AI 识别)
  | 'list'       // 列表组件 (AI 识别)
  | 'input'      // 输入框 (AI 识别)
  | 'toggle'     // 开关组件 (AI 识别)
  | 'slider'     // 滑动条 (AI 识别)
  | 'progress'   // 进度条 (AI 识别)
  | 'unknown'    // 未识别类型

/**
 * Cocos Creator 组件类型
 */
export type CocosComponentType =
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

/**
 * IR 节点 - 中间表示结构
 * 连接 PSD 与 AI / Cocos 的核心桥梁
 */
export interface IRNode {
  /** 唯一标识符 */
  id: string
  /** 节点名称 (可能被 AI 优化过) */
  name: string
  /** 原始 PSD 图层名称 */
  originalName: string
  /** 语义化节点类型 */
  nodeType: IRNodeType
  /** 矩形区域 */
  rect: {
    x: number
    y: number
    w: number
    h: number
  }
  /** 锚点 [0-1, 0-1]，默认 [0.5, 0.5] */
  anchor: [number, number]
  /** 可见性 */
  visible: boolean
  /** 透明度 0-1 */
  opacity: number
  /** 子节点 */
  children: IRNode[]
  /** 原始图层ID列表 (追踪合并来源) */
  rawLayers: string[]
  /** AI 标签 (用于标记特征，如 "九宫格", "可点击" 等) */
  tags: string[]
  /** 建议的 Cocos 组件类型 */
  suggestedComponent?: CocosComponentType
  /** 组件置信度 0-1 */
  componentConfidence?: number
  /** 关联的原始 LayerInfo (用于导出时获取资源) */
  sourceLayer?: LayerInfo
  /** 文本内容 (仅文本节点) */
  textContent?: string
  /** 文本样式 (仅文本节点) */
  textStyle?: {
    fontSize?: number
    fontFamily?: string
    color?: string
    align?: 'left' | 'center' | 'right'
  }
}

/**
 * IR 文档 - 完整的中间表示
 */
export interface IRDocument {
  /** 文档宽度 */
  width: number
  /** 文档高度 */
  height: number
  /** 原始文件名 */
  fileName: string
  /** 根节点列表 */
  nodes: IRNode[]
  /** 元数据 */
  metadata: {
    /** 创建时间 */
    createdAt: string
    /** 源 PSD 图层总数 */
    originalLayerCount: number
    /** IR 节点总数 */
    irNodeCount: number
    /** 是否经过 AI 优化 */
    aiOptimized: boolean
    /** 目标引擎 */
    targetEngine?: string
  }
}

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
  exportPsd: boolean
  exportPng: boolean
  exportJson: boolean
  exportHtml: boolean
  /** 导出 Cocos Creator Prefab */
  exportCocosPrefab: boolean
  trimTransparency: boolean
  scale: number
  outputPrefix: string
}

export interface LayerExportData {
  name: string
  path: string
  x: number
  y: number
  width: number
  height: number
  visible: boolean
  opacity: number
  type: string
  children?: LayerExportData[]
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
  applied?: boolean
  ignored?: boolean
}
