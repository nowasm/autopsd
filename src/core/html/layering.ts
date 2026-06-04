/**
 * LayoutTree（DOM 抽取的纯几何/样式树）→ IR（面向 PSD 写出的节点树）。
 *
 * 分类规则：
 *  - 有保留的子元素 → group；若自身有绘制，则在子层最前合成一个 "<name> · bg"
 *    像素层（PSD 组本身不能携带绘制）。
 *  - 叶子 + 自身文本 → text 层。
 *  - 叶子 + (有自绘 / 是 img / 有背景图) → pixel 层。
 *  - 其它叶子（空 div 等）→ 丢弃。
 *
 * 剪枝：无自绘、无文本、仅含单个子元素的「纯包装」节点直接折叠，避免 PSD 里
 * 出现一长串空图层组。
 */
import type { IRNode, LayoutNode, LayoutTree } from './layout-types'
import { hasOwnPaint } from './paint'

function nodeName(n: LayoutNode): string {
  if (n.id) return `#${n.id}`
  const cls = (n.className || '').trim().split(/\s+/).filter(Boolean)[0]
  if (cls) return `${n.tag}.${cls}`
  if (n.ownText) {
    const t = n.ownText.slice(0, 24)
    return n.ownText.length > 24 ? `${t}…` : t
  }
  return n.tag
}

function isImage(n: LayoutNode): boolean {
  return (n.tag === 'img' && !!n.imgSrc) || !!n.bgImageSrc
}

function hasText(n: LayoutNode): boolean {
  return n.ownText.trim().length > 0
}

function scaledRect(n: LayoutNode, scale: number) {
  return {
    x: Math.round(n.rect.x * scale),
    y: Math.round(n.rect.y * scale),
    width: Math.round(n.rect.width * scale),
    height: Math.round(n.rect.height * scale),
  }
}

function opacityOf(n: LayoutNode): number {
  const o = parseFloat(n.style.opacity)
  return Number.isFinite(o) ? Math.min(1, Math.max(0, o)) : 1
}

/**
 * 把一个 LayoutNode 转成 0 或 1 个 IRNode。返回 null 表示该节点无内容可输出。
 */
function convert(n: LayoutNode, scale: number): IRNode | null {
  // 先递归处理子元素，得到保留下来的子 IR
  const childIR: IRNode[] = []
  for (const c of n.children) {
    const ir = convert(c, scale)
    if (ir) childIR.push(ir)
  }

  const ownPaint = hasOwnPaint(n)
  const img = isImage(n)
  const text = hasText(n)
  const rect = scaledRect(n, scale)
  const opacity = opacityOf(n)

  // 叶子（无保留子元素）
  if (childIR.length === 0) {
    if (text && (ownPaint || img)) {
      // 既有文字又有自身绘制（典型：带背景的按钮 / 徽标）——
      // 拆成「bg 像素层 + 文字层」的小组，背景不被文字盖掉。
      const bg: IRNode = {
        kind: 'pixel',
        pixelKind: img ? 'img' : 'box',
        name: `${nodeName(n)} · bg`,
        rect,
        opacity: 1,
        children: [],
        source: n,
      }
      const txt: IRNode = { kind: 'text', name: nodeName(n), rect, opacity: 1, children: [], source: n }
      return { kind: 'group', name: nodeName(n), rect, opacity, children: [bg, txt], source: n }
    }
    if (img) {
      return { kind: 'pixel', pixelKind: 'img', name: nodeName(n), rect, opacity, children: [], source: n }
    }
    if (text) {
      return { kind: 'text', name: nodeName(n), rect, opacity, children: [], source: n }
    }
    if (ownPaint) {
      return { kind: 'pixel', pixelKind: 'box', name: nodeName(n), rect, opacity, children: [], source: n }
    }
    return null
  }

  // 含子元素：剪枝纯包装节点 —— 无自绘 / 无文本 / 无图，且只有 1 个子 IR，
  // 直接把子 IR 提上来（避免空组嵌套）。
  if (!ownPaint && !img && !text && childIR.length === 1) {
    return childIR[0]
  }

  // 否则作为 group。自身有绘制（含背景图/纯绘制）→ 合成 bg 层放最前。
  const groupChildren: IRNode[] = []
  if (img) {
    groupChildren.push({
      kind: 'pixel',
      pixelKind: 'img',
      name: `${nodeName(n)} · bg`,
      rect,
      opacity: 1,
      children: [],
      source: n,
    })
  } else if (ownPaint) {
    groupChildren.push({
      kind: 'pixel',
      pixelKind: 'box',
      name: `${nodeName(n)} · bg`,
      rect,
      opacity: 1,
      children: [],
      source: n,
    })
  }
  // 该节点自身也带文本（既是容器又有直接文字）→ 追加一个文本层
  if (text) {
    groupChildren.push({
      kind: 'text',
      name: nodeName(n),
      rect,
      opacity: 1,
      children: [],
      source: n,
    })
  }
  groupChildren.push(...childIR)

  return {
    kind: 'group',
    name: nodeName(n),
    rect,
    opacity,
    children: groupChildren,
    source: n,
  }
}

export interface IRDocument {
  width: number
  height: number
  /** 导出缩放，与 IR.rect 里已乘的 scale 一致；writer 自绘 / 文字按此放大 */
  scale: number
  root: IRNode
}

/** 把整棵 LayoutTree 转成 IR 文档（root 始终是一个 group，对应 body）。 */
export function buildIR(tree: LayoutTree): IRDocument {
  const width = Math.max(1, Math.round(tree.canvasWidth * tree.scale))
  const height = Math.max(1, Math.round(tree.canvasHeight * tree.scale))
  const converted = convert(tree.root, tree.scale)

  // 兜底：body 没产出任何东西时给个空 group，避免后续空指针。
  const root: IRNode =
    converted && converted.kind === 'group'
      ? converted
      : {
          kind: 'group',
          name: 'body',
          rect: { x: 0, y: 0, width, height },
          opacity: 1,
          children: converted ? [converted] : [],
          source: tree.root,
        }

  return { width, height, scale: tree.scale, root }
}
