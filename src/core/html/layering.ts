/**
 * CapturedTree（带 PNG / 文字信息的 DOM 树）→ IR（面向 PSD 写出的节点树）。
 *
 * 默认（高保真）：每个有内容的元素 → 一张隔离截图像素层；容器 → 组。
 * --editable-text：文字元素 → 可编辑文字层；若它还有盒子绘制，则背景另成一张
 * 「不含文字」的像素层垫在底下（拆成「bg 像素层 + 文字层」的小组）。
 *
 * CSS opacity 是「组语义」：容器/拆分元素的 opacity 落到外层 group，内部子层 opacity
 * 归 1；单层元素的 opacity 落到该层本身。（截图时元素自身 opacity 已中和为 1。）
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

function convert(node: CapturedNode, scale: number, editable: boolean): IRNode | null {
  const childIR: IRNode[] = []
  for (const c of node.children) {
    const ir = convert(c, scale, editable)
    if (ir) childIR.push(ir)
  }

  const rect = scaled(node.rect, scale)
  const wantText = editable && !!node.text
  const hasOthers = childIR.length > 0 || wantText

  // 该节点自身贡献的层（背景像素 / 可编辑文字）。opacity 先记「自身固有」透明度。
  const selfs: IRNode[] = []
  if (node.png) {
    selfs.push({
      kind: 'pixel',
      name: hasOthers ? `${node.name} · bg` : node.name,
      rect,
      opacity: 1,
      children: [],
      png: node.png,
    })
  }
  if (wantText && node.text) {
    selfs.push({
      kind: 'text',
      name: node.name,
      // 文字层用「文字实际包围盒」定位，消除 padding / 居中 / 行高偏移
      rect: scaled(node.text.rect, scale),
      opacity: node.text.color.a, // 半透明文字（如 rgba 白 .85）落到图层 opacity
      children: [],
      text: node.text,
    })
  }

  // 叶子
  if (childIR.length === 0) {
    if (selfs.length === 0) return null
    if (selfs.length === 1) {
      // 单层直接返回：把元素自身 opacity 乘进去
      selfs[0].opacity *= node.opacity
      return selfs[0]
    }
    return { kind: 'group', name: node.name, rect, opacity: node.opacity, children: selfs }
  }

  // 纯包装：无自绘、无文字、单个子元素 → 折叠
  if (selfs.length === 0 && childIR.length === 1 && !node.paint) return childIR[0]

  return {
    kind: 'group',
    name: node.name,
    rect,
    opacity: node.opacity,
    children: [...selfs, ...childIR],
  }
}

export interface IRDocument {
  width: number
  height: number
  root: IRNode
}

export function buildIR(tree: CapturedTree): IRDocument {
  const width = Math.max(1, Math.round(tree.cssWidth * tree.scale))
  const height = Math.max(1, Math.round(tree.cssHeight * tree.scale))
  const converted = convert(tree.root, tree.scale, tree.editableText)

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
