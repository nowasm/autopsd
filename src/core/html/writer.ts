/**
 * IR 节点树 → ag-psd 图层树（Psd 对象）。
 *
 *  - group → 图层组（folder），不携带自绘；
 *  - pixel(box) → 从 CSS 自绘的像素层；
 *  - pixel(img) → 画 <img> / 背景图真实像素的层；
 *  - text → 可编辑文字层（带预览像素）。
 *
 * 整条链路只在 Node CLI 里跑，所以图片字节直接用 node fetch / fs 取。
 */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { Layer, Psd } from 'ag-psd'
import { createCanvas, loadImage, type CanvasLike } from '../canvas/factory'
import type { IRNode } from './layout-types'
import type { IRDocument } from './layering'
import { paintBox } from './paint'
import { mapBoxShadow } from './effects'
import { buildText } from './text'

type AgCanvas = Layer['canvas']

/** 取图片字节：支持 data: / file:// / http(s) / 本地路径 */
async function fetchImageBytes(src: string): Promise<Uint8Array | null> {
  try {
    if (src.startsWith('data:')) {
      const comma = src.indexOf(',')
      const b64 = comma >= 0 ? src.slice(comma + 1) : src
      return new Uint8Array(Buffer.from(b64, 'base64'))
    }
    if (src.startsWith('file://')) {
      return new Uint8Array(await readFile(fileURLToPath(src)))
    }
    if (/^https?:\/\//i.test(src)) {
      const res = await fetch(src)
      if (!res.ok) return null
      return new Uint8Array(await res.arrayBuffer())
    }
    // 普通本地路径
    return new Uint8Array(await readFile(src))
  } catch {
    return null
  }
}

/** 画一张铺满 rect 的图片像素层画布；失败返回 null */
async function renderImage(node: IRNode): Promise<CanvasLike | null> {
  const src = node.source.tag === 'img' ? node.source.imgSrc : node.source.bgImageSrc
  if (!src) return null
  const bytes = await fetchImageBytes(src)
  if (!bytes) return null
  let img
  try {
    img = await loadImage(bytes)
  } catch {
    return null
  }
  const w = Math.max(1, node.rect.width)
  const h = Math.max(1, node.rect.height)
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D
  // 直接拉伸铺满盒子（对应 background-size: 100% 100% / <img> 的显示框）
  ctx.drawImage(img as unknown as CanvasImageSource, 0, 0, w, h)
  return canvas
}

function pixelLayerBase(node: IRNode): Layer {
  const { x, y, width, height } = node.rect
  return {
    name: node.name,
    left: x,
    top: y,
    right: x + width,
    bottom: y + height,
    opacity: node.opacity,
    blendMode: 'normal',
  }
}

async function convertNode(node: IRNode, scale: number): Promise<Layer | null> {
  if (node.kind === 'group') {
    const children: Layer[] = []
    for (const c of node.children) {
      const layer = await convertNode(c, scale)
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
    // IR.rect 已是 scaled 坐标；buildText 用未缩放的 source.rect × scale 还原出
    // 同样大小的盒子，left/top 用 IR 坐标对齐。
    const { x, y } = node.rect
    const { textData, preview } = buildText(node.source, scale, x, y)
    const layer: Layer = {
      ...pixelLayerBase(node),
      canvas: preview as unknown as AgCanvas,
      text: textData,
    }
    return layer
  }

  // pixel
  let canvas: CanvasLike | null = null
  if (node.pixelKind === 'img') {
    canvas = await renderImage(node)
    // 图片取不到时退回自绘盒子（可能有背景色兜底）
    if (!canvas) {
      const box = paintBox(node.source, scale)
      canvas = box.painted ? box.canvas : null
    }
  } else {
    const box = paintBox(node.source, scale)
    canvas = box.painted ? box.canvas : null
  }
  if (!canvas) return null

  const layer: Layer = {
    ...pixelLayerBase(node),
    canvas: canvas as unknown as AgCanvas,
  }
  const fx = mapBoxShadow(node.source.style.boxShadow, scale)
  if (fx) layer.effects = fx
  return layer
}

/**
 * 把 IR 文档组装成 ag-psd Psd 对象。
 * 注意：IR 里的坐标/尺寸已经乘过 scale，因此这里所有传入下游的 scale 都用 1。
 */
export async function buildPsd(doc: IRDocument): Promise<Psd> {
  const children: Layer[] = []
  for (const c of doc.root.children) {
    const layer = await convertNode(c, doc.scale)
    if (layer) children.push(layer)
  }
  return {
    width: doc.width,
    height: doc.height,
    children,
  }
}
