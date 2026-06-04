/**
 * HTML → PSD 的中间数据类型。
 *
 * 分两层：
 *  1. LayoutNode —— capture.ts 在浏览器里遍历 DOM 抽出来的「纯数据」节点树，
 *     必须可 JSON 序列化（要从 page.evaluate 里传回 Node），所以只含原始值。
 *  2. IRNode —— layering.ts 把 LayoutNode 分类/剪枝后得到的、面向 PSD 写出的
 *     节点（group / pixel / text），writer.ts 据此产出 ag-psd 图层。
 */

/** 元素在文档坐标系里的矩形（含滚动偏移，单位 CSS px，未乘 scale） */
export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * 从 getComputedStyle 抽出的样式子集 —— 只保留分层 / 自绘 / 文字需要的字段。
 * 全部是字符串（computedStyle 的原样值），由 paint/text/effects 各自再解析。
 */
export interface ComputedStyleSubset {
  backgroundColor: string
  backgroundImage: string
  // 四边边框：宽度 / 样式 / 颜色
  borderTopWidth: string
  borderRightWidth: string
  borderBottomWidth: string
  borderLeftWidth: string
  borderTopStyle: string
  borderRightStyle: string
  borderBottomStyle: string
  borderLeftStyle: string
  borderTopColor: string
  borderRightColor: string
  borderBottomColor: string
  borderLeftColor: string
  // 四角圆角（可能含两个半径，paint.ts 取第一个数值近似）
  borderTopLeftRadius: string
  borderTopRightRadius: string
  borderBottomRightRadius: string
  borderBottomLeftRadius: string
  boxShadow: string
  opacity: string
  color: string
  fontFamily: string
  fontSize: string
  fontWeight: string
  fontStyle: string
  lineHeight: string
  letterSpacing: string
  textAlign: string
  textTransform: string
  display: string
  position: string
  zIndex: string
  overflow: string
  visibility: string
  transform: string
}

/** capture.ts 输出的 DOM 节点（可序列化） */
export interface LayoutNode {
  /** 标签名小写，如 'div' / 'img' / 'h1' */
  tag: string
  id: string
  className: string
  rect: Rect
  style: ComputedStyleSubset
  /** 该元素「直接」文本（不含子元素文本），已 trim；无则空串 */
  ownText: string
  /** <img> 源地址（绝对化后）；非 img 为空串 */
  imgSrc: string
  /** <img> 原始像素尺寸 */
  imgNaturalWidth: number
  imgNaturalHeight: number
  /** background-image: url(...) 的源地址（绝对化）；无则空串 */
  bgImageSrc: string
  children: LayoutNode[]
}

/** capture.ts 的整树输出 */
export interface LayoutTree {
  /** PSD 画布尺寸（CSS px，未乘 scale）：宽 = viewport 宽，高 = 整页或 viewport 高 */
  canvasWidth: number
  canvasHeight: number
  /** 设备像素比 / 导出缩放（由 --scale 注入），用于 paint 与坐标换算 */
  scale: number
  root: LayoutNode
}

/** layering.ts 产出的、面向 PSD 写出的节点种类 */
export type IRNodeKind = 'group' | 'pixel' | 'text'

export interface IRNode {
  kind: IRNodeKind
  name: string
  /** 文档坐标系矩形，已乘 scale（即最终 PSD 像素坐标） */
  rect: Rect
  opacity: number
  /** 仅 group / pixel 有意义；text 不参与 */
  children: IRNode[]
  /** 原始 LayoutNode，供 writer 取样式自绘 / 取文本 */
  source: LayoutNode
  /**
   * pixel 层的绘制意图：
   *  - 'box'  从 CSS 自绘盒子（bg/border/radius/shadow）
   *  - 'img'  画 <img> 或 background-image 的真实图片
   */
  pixelKind?: 'box' | 'img'
}
