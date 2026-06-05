/**
 * HTML → PSD 的中间数据类型（隔离截图渲染模式）。
 *
 * 默认渲染策略：不从 CSS 重画，而是让浏览器渲染、对每个元素做「隔离截图」——
 * 截图时把它的子元素藏起来，只留它自身的绘制（背景/边框/渐变/阴影/文字/图片
 * 全是浏览器原样输出）。所以中间结构很薄：几何 + 分组信息 + 每个像素层的 PNG。
 *
 * --editable-text 模式：文字元素改为输出「可编辑文字层」，背景另截一张「只有背景
 * 没有文字」的像素层；非文字元素仍走隔离截图。
 */

/** 元素在文档坐标系里的矩形（CSS px，未乘 scale） */
export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** 可编辑文字层需要的样式信息（从 computedStyle 抽出，单位已转 px / 数值） */
export interface TextInfo {
  text: string
  /**
   * 文字**实际渲染**的包围盒（文档坐标，CSS px）——来自 Range.getBoundingClientRect，
   * 不是元素 border-box。这样能消除 padding / flex 居中 / line-height 带来的位置偏移。
   */
  rect: Rect
  /** 首行基线的文档 y（CSS px）。优先用「像素测量」得到；点文字用它精确锚定 */
  baselinePx: number
  /** 实际墨迹 ascent（基线→墨迹最顶，CSS px）。配合像素测得的墨迹顶端反推基线 */
  inkAscentPx: number
  /** 是否单行（单行用点文字精确定位；多行回退到 box 文字以支持换行） */
  singleLine: boolean
  /** 完整 font-family 回退链（已去引号），首项是浏览器首选字体 */
  fontFamilies: string[]
  fontSizePx: number
  fontWeight: number
  italic: boolean
  /** 已被浏览器规范化为 rgba 的颜色（支持 oklch/lab/named 等任意 CSS 颜色） */
  color: { r: number; g: number; b: number; a: number }
  lineHeightPx: number
  letterSpacingPx: number
  textAlign: string
}

/**
 * capture 在页面里遍历 DOM 得到的节点（可 JSON 序列化部分）。
 * `png` 由 Node 端隔离截图后回填，不参与序列化。
 */
export interface CapturedNode {
  /** data-h2p-id，页面里打的稳定标记，截图时按它定位元素 */
  id: string
  tag: string
  /** 展示名（取 id / class / 文本 / 标签） */
  name: string
  /** 文档坐标矩形（CSS px） */
  rect: Rect
  /** 元素自身 opacity（CSS group 语义，映射到 PSD 图层/组的 opacity） */
  opacity: number
  /**
   * 是否需要保留并产出内容：有「盒子绘制」(boxPaint) 或文字 (text) 之一即为 true。
   * 用于剪枝纯空节点。
   */
  paint: boolean
  /** 是否有「盒子绘制」：背景/边框/阴影/图片（不含文字）→ 需要一张背景像素层 */
  boxPaint: boolean
  /** 直接文本样式信息（有自身文字时存在），用于 --editable-text 模式 */
  text?: TextInfo
  children: CapturedNode[]
  /** Node 端隔离截图回填的 PNG 字节 */
  png?: Uint8Array
}

export interface CapturedTree {
  /** PSD 画布尺寸（CSS px，未乘 scale）：宽=viewport 宽，高=整页或 viewport 高 */
  cssWidth: number
  cssHeight: number
  /** 导出缩放（= 浏览器 deviceScaleFactor，截图像素已是 scale×） */
  scale: number
  /** 本次是否走 --editable-text 模式 */
  editableText: boolean
  root: CapturedNode
}

/**
 * 一段文字按字形覆盖切出的 run（用于 PSD styleRuns，实现逐字形字体回退）。
 * length 为 UTF-16 码元数。
 */
export interface ResolvedRun {
  length: number
  /** PostScript 名 —— 写进 PSD 文字层，Photoshop 据此选到该字重那一款 */
  psName: string
  weightClass: number
  italic: boolean
}

/**
 * 把整段文字解析成按字体分段的 runs（按 family 回退链 + 字重 + 字形覆盖）。
 * 解析不到（无该家族字体）返回 null，调用方退回「家族名 + fauxBold」。
 */
export type FontResolver = (
  families: string[],
  weight: number,
  italic: boolean,
  text: string
) => ResolvedRun[] | null

/** layering 产出的、面向 PSD 写出的节点 */
export type IRNodeKind = 'group' | 'pixel' | 'text'

export interface IRNode {
  kind: IRNodeKind
  name: string
  /** 文档坐标矩形，已乘 scale（最终 PSD 像素坐标） */
  rect: Rect
  opacity: number
  children: IRNode[]
  /** pixel 层的像素（PNG 字节）；group / text 无 */
  png?: Uint8Array
  /** text 层的文字信息；其它 kind 无 */
  text?: TextInfo
}
