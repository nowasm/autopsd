/**
 * CapturedTree（带 PNG 的 DOM 树）→ IR（面向 PSD 写出的节点树）。
 *
 *  - 有保留子元素 → group；若自身有绘制，则在子层最前加一个 "<name> · bg" 像素层。
 *  - 叶子且有像素 → pixel 层。
 *  - 无自绘、仅单个子元素的纯包装节点 → 折叠（避免空组嵌套）。
 *
 * CSS opacity 是「组语义」：作用于元素自身+子树整体。所以容器的 opacity 落到
 * group 上、其自身 bg 层 opacity 归 1；叶子的 opacity 落到该像素层。（截图时已把
 * 元素自身 opacity 中和为 1，故这里用 opacity 复原不会与像素里的透明度叠加。）
 */
import type { CapturedNode, CapturedTree, IRNode, Rect } from './layout-types'

function scaled(r: Rect, scale: number): Rect {
  return {
    x: Math.round(r.x * scale),
    y: Math.round(r.y * scale),
    width: Math.round(r.width * scale),
    height: Math.round(r.height * scale),
  }
}

function convert(node: CapturedNode, scale: number): IRNode | null {
  const childIR: IRNode[] = []
  for (const c of node.children) {
    const ir = convert(c, scale)
    if (ir) childIR.push(ir)
  }

  const rect = scaled(node.rect, scale)
  const hasPixels = node.paint && !!node.png

  // 叶子
  if (childIR.length === 0) {
    if (hasPixels) {
      return { kind: 'pixel', name: node.name, rect, opacity: node.opacity, children: [], png: node.png }
    }
    return null
  }

  // 纯包装：无自绘、单个子元素 → 直接提升子层
  if (!node.paint && childIR.length === 1) return childIR[0]

  const groupChildren: IRNode[] = []
  if (hasPixels) {
    groupChildren.push({
      kind: 'pixel',
      name: `${node.name} · bg`,
      rect,
      opacity: 1,
      children: [],
      png: node.png,
    })
  }
  groupChildren.push(...childIR)

  return { kind: 'group', name: node.name, rect, opacity: node.opacity, children: groupChildren }
}

export interface IRDocument {
  width: number
  height: number
  root: IRNode
}

export function buildIR(tree: CapturedTree): IRDocument {
  const width = Math.max(1, Math.round(tree.cssWidth * tree.scale))
  const height = Math.max(1, Math.round(tree.cssHeight * tree.scale))
  const converted = convert(tree.root, tree.scale)

  const root: IRNode =
    converted && converted.kind === 'group'
      ? converted
      : {
          kind: 'group',
          name: 'body',
          rect: { x: 0, y: 0, width, height },
          opacity: 1,
          children: converted ? [converted] : [],
        }

  return { width, height, root }
}
