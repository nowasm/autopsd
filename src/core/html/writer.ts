/**
 * IR 节点树 → ag-psd 图层树（Psd 对象）。
 *
 *  - group → 图层组（folder）；
 *  - pixel → 像素层，像素来自浏览器隔离截图的 PNG（渐变/阴影/字体/混合已烘焙进去）。
 *
 * 不再从 CSS 自绘，也不再生成可编辑文字层 —— 一切以浏览器渲染像素为准，换取高保真。
 */
import type { Layer, Psd } from 'ag-psd'
import { createCanvas, loadImage, type CanvasLike } from '../canvas/factory'
import type { IRNode, FontResolver } from './layout-types'
import type { IRDocument } from './layering'
import { buildText } from './text'

type AgCanvas = Layer['canvas']

/** 把 PNG 字节解码并画到一张同尺寸 canvas（ag-psd 图层需要 canvas，不直接吃 PNG）。 */
async function pngToCanvas(png: Uint8Array): Promise<CanvasLike | null> {
  let img
  try {
    img = await loadImage(png)
  } catch {
    return null
  }
  const w = (img as { width?: number }).width ?? 0
  const h = (img as { height?: number }).height ?? 0
  if (w <= 0 || h <= 0) return null
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D
  ctx.drawImage(img as unknown as CanvasImageSource, 0, 0)
  return canvas
}

async function convertNode(
  node: IRNode,
  scale: number,
  resolveFont?: FontResolver
): Promise<Layer | null> {
  if (node.kind === 'group') {
    const children: Layer[] = []
    for (const c of node.children) {
      const layer = await convertNode(c, scale, resolveFont)
      if (layer) children.push(layer)
    }
    if (children.length === 0) return null
    return {
      name: node.name,
      opacity: node.opacity,
      blendMode: 'normal',
      opened: true,
      children,
    }
  }

  if (node.kind === 'text') {
    if (!node.text) return null
    const { x, y, width, height } = node.rect
    const baseline = Math.round(node.text.baselinePx * scale)
    const { textData, preview } = buildText(node.text, scale, x, y, width, height, baseline, resolveFont)
    return {
      name: node.name,
      left: x,
      top: y,
      right: x + preview.width,
      bottom: y + preview.height,
      opacity: node.opacity,
      blendMode: 'normal',
      canvas: preview as unknown as AgCanvas,
      text: textData,
    }
  }

  // pixel
  if (!node.png) return null
  const canvas = await pngToCanvas(node.png)
  if (!canvas) return null

  const { x, y } = node.rect
  // 用截图实际像素尺寸定边界（避免 round 误差），位置用 IR 坐标（已乘 scale）。
  return {
    name: node.name,
    left: x,
    top: y,
    right: x + canvas.width,
    bottom: y + canvas.height,
    opacity: node.opacity,
    blendMode: 'normal',
    canvas: canvas as unknown as AgCanvas,
  }
}

export async function buildPsd(
  doc: IRDocument,
  scale: number,
  resolveFont?: FontResolver
): Promise<Psd> {
  const children: Layer[] = []
  for (const c of doc.root.children) {
    const layer = await convertNode(c, scale, resolveFont)
    if (layer) children.push(layer)
  }
  return {
    width: doc.width,
    height: doc.height,
    children,
  }
}
