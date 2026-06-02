import { readPsd, type Layer as AgPsdLayer, type Psd as AgPsd } from 'ag-psd'
import type { LayerInfo, PsdDocument } from './types'
import { applyLayerEffects, hasRenderableEffects } from './effects'
import { createCanvas } from '../canvas/factory'

let layerIdCounter = 0

function generateLayerId(): string {
  return `layer_${++layerIdCounter}`
}

function getLayerType(layer: AgPsdLayer): LayerInfo['type'] {
  if (layer.children && layer.children.length > 0) {
    return 'group'
  }
  if (layer.text) {
    return 'text'
  }
  if (layer.vectorMask || layer.vectorStroke) {
    return 'shape'
  }
  return 'layer'
}

function layerToCanvas(layer: AgPsdLayer): HTMLCanvasElement | null {
  if (!layer.canvas) return null
  return layer.canvas as HTMLCanvasElement
}

function generateThumbnail(layer: AgPsdLayer, maxSize = 48): string | undefined {
  const canvas = layerToCanvas(layer)
  if (!canvas) return undefined

  const scale = Math.min(maxSize / canvas.width, maxSize / canvas.height, 1)
  const thumbWidth = Math.floor(canvas.width * scale)
  const thumbHeight = Math.floor(canvas.height * scale)

  if (thumbWidth <= 0 || thumbHeight <= 0) return undefined

  const thumbCanvas = createCanvas(thumbWidth, thumbHeight)
  const ctx = thumbCanvas.getContext('2d')
  if (!ctx) return undefined

  ctx.drawImage(canvas, 0, 0, thumbWidth, thumbHeight)
  return thumbCanvas.toDataURL('image/png')
}

/**
 * 计算图层的边界框（如果是组则递归计算子节点的合并边界）
 */
function calculateLayerBounds(layer: LayerInfo): { left: number; top: number; right: number; bottom: number } {
  // 如果有子节点，计算所有子节点的合并边界
  if (layer.children && layer.children.length > 0) {
    let minLeft = Infinity
    let minTop = Infinity
    let maxRight = -Infinity
    let maxBottom = -Infinity

    for (const child of layer.children) {
      const childBounds = calculateLayerBounds(child)
      minLeft = Math.min(minLeft, childBounds.left)
      minTop = Math.min(minTop, childBounds.top)
      maxRight = Math.max(maxRight, childBounds.right)
      maxBottom = Math.max(maxBottom, childBounds.bottom)
    }

    // 如果没有有效的子节点边界，返回原始边界
    if (minLeft === Infinity || minTop === Infinity || maxRight === -Infinity || maxBottom === -Infinity) {
      return { left: layer.left, top: layer.top, right: layer.right, bottom: layer.bottom }
    }

    return { left: minLeft, top: minTop, right: maxRight, bottom: maxBottom }
  }

  // 非组节点，直接返回自身边界
  return { left: layer.left, top: layer.top, right: layer.right, bottom: layer.bottom }
}

function parseLayer(
  layer: AgPsdLayer,
  parentPath: string = '',
  parent?: LayerInfo
): LayerInfo {
  const name = layer.name || 'Unnamed Layer'
  const path = parentPath ? `${parentPath}/${name}` : name

  const left = layer.left ?? 0
  const top = layer.top ?? 0
  const right = layer.right ?? left
  const bottom = layer.bottom ?? top

  const layerInfo: LayerInfo = {
    id: generateLayerId(),
    name,
    type: getLayerType(layer),
    visible: !layer.hidden,
    // ag-psd v29 起 Layer.opacity 已经归一化到 0-1，直接透传即可
    opacity: layer.opacity ?? 1,
    blendMode: layer.blendMode || 'normal',
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
    path,
    originalLayer: layer,
    thumbnail: generateThumbnail(layer),
    parent,
    selected: false,
    expanded: true,
  }

  if (layer.children && layer.children.length > 0) {
    layerInfo.children = layer.children.map((child) =>
      parseLayer(child, path, layerInfo)
    )
    
    // 组节点：根据子节点计算合并边界
    const bounds = calculateLayerBounds(layerInfo)
    layerInfo.left = bounds.left
    layerInfo.top = bounds.top
    layerInfo.right = bounds.right
    layerInfo.bottom = bounds.bottom
    layerInfo.width = bounds.right - bounds.left
    layerInfo.height = bounds.bottom - bounds.top
  }

  return layerInfo
}

interface CompositeImageResult {
  dataUrl: string
  width: number
  height: number
}

function generateCompositeImage(psd: AgPsd): CompositeImageResult | undefined {
  if (!psd.canvas) return undefined
  const sourceCanvas = psd.canvas as HTMLCanvasElement
  
  // 直接使用原始 canvas，不做任何缩放
  // 保留 canvas 的原始尺寸信息，供显示时计算缩放比例
  return {
    dataUrl: sourceCanvas.toDataURL('image/png'),
    width: sourceCanvas.width,
    height: sourceCanvas.height,
  }
}

/**
 * 共用核心解析逻辑：接收原始 PSD 字节 + 文件名，输出标准化 PsdDocument。
 * 浏览器侧的 parsePsdFile 和 Node CLI 侧的 parsePsdBuffer 都走这里。
 */
export async function parsePsdBuffer(
  arrayBuffer: ArrayBuffer,
  fileName: string
): Promise<PsdDocument> {
  // Reset layer ID counter for each new file
  layerIdCounter = 0

  const psd = readPsd(arrayBuffer, {
    skipThumbnail: false,
    skipCompositeImageData: false,
  })

  const layers: LayerInfo[] = []
  if (psd.children) {
    for (const child of psd.children) {
      layers.push(parseLayer(child, ''))
    }
  }

  const compositeResult = generateCompositeImage(psd)

  return {
    width: psd.width,
    height: psd.height,
    colorMode: psd.colorMode ?? 3,
    channels: psd.channels ?? 4,
    bitsPerChannel: psd.bitsPerChannel ?? 8,
    layers,
    originalPsd: psd,
    compositeImage: compositeResult?.dataUrl,
    compositeImageSize: compositeResult ? { width: compositeResult.width, height: compositeResult.height } : undefined,
    fileName,
  }
}

export async function parsePsdFile(file: File): Promise<PsdDocument> {
  return parsePsdBuffer(await file.arrayBuffer(), file.name)
}

export function flattenLayers(layers: LayerInfo[]): LayerInfo[] {
  const result: LayerInfo[] = []

  function traverse(layerList: LayerInfo[]) {
    for (const layer of layerList) {
      result.push(layer)
      if (layer.children) {
        traverse(layer.children)
      }
    }
  }

  traverse(layers)
  return result
}

export function findLayerByPath(
  layers: LayerInfo[],
  path: string
): LayerInfo | undefined {
  const flat = flattenLayers(layers)
  return flat.find((layer) => layer.path === path)
}

export function findLayerById(
  layers: LayerInfo[],
  id: string
): LayerInfo | undefined {
  const flat = flattenLayers(layers)
  return flat.find((layer) => layer.id === id)
}

/** 带唯一定位路径的图层条目 */
export interface LocatedLayer {
  layer: LayerInfo
  /** 唯一定位路径：同名兄弟用 ` [k]` 后缀区分，全树唯一 */
  locator: string
  depth: number
}

/**
 * 深度优先遍历图层树，为每个节点计算唯一定位路径。
 * 同名兄弟节点会被加上 ` [1]` / ` [2]` … 后缀，保证 locator 全树唯一 ——
 * 这是「应用 AI 建议时定位到正确节点」的基础。
 */
export function buildLocatedLayers(layers: LayerInfo[]): LocatedLayer[] {
  const out: LocatedLayer[] = []
  const walk = (list: LayerInfo[], parentLoc: string, depth: number) => {
    const nameCount = new Map<string, number>()
    for (const l of list) {
      nameCount.set(l.name, (nameCount.get(l.name) ?? 0) + 1)
    }
    const seen = new Map<string, number>()
    for (const l of list) {
      const k = (seen.get(l.name) ?? 0) + 1
      seen.set(l.name, k)
      const seg = (nameCount.get(l.name) ?? 0) > 1 ? `${l.name} [${k}]` : l.name
      const locator = parentLoc ? `${parentLoc}/${seg}` : seg
      out.push({ layer: l, locator, depth })
      if (l.children && l.children.length > 0) {
        walk(l.children, locator, depth + 1)
      }
    }
  }
  walk(layers, '', 0)
  return out
}

/**
 * 把 AI 返回的 target 字符串解析回具体图层。容错顺序：
 *  1. 精确匹配唯一定位路径
 *  2. 当作图层 id
 *  3. 去掉 [k] 后缀的宽松路径匹配（唯一才接受）
 *  4. 末段名字在全树唯一时接受
 *  5. 宽松路径有多个匹配时取第一个兜底
 */
export function resolveLayerLocator(
  layers: LayerInfo[],
  rawTarget: string
): LayerInfo | undefined {
  if (!rawTarget || typeof rawTarget !== 'string') return undefined
  const target = rawTarget.trim().replace(/^[«"'`]+|[»"'`]+$/g, '').trim()
  if (!target) return undefined

  const located = buildLocatedLayers(layers)

  const exact = located.find((e) => e.locator === target)
  if (exact) return exact.layer

  const byId = located.find((e) => e.layer.id === target)
  if (byId) return byId.layer

  const stripK = (s: string) => s.replace(/\s*\[\d+\]\s*$/g, '').trim()
  const normTarget = target.split('/').map(stripK).join('/')
  const loose = located.filter(
    (e) => e.locator.split('/').map(stripK).join('/') === normTarget
  )
  if (loose.length === 1) return loose[0].layer

  const lastSeg = stripK(target.split('/').pop() ?? '')
  const byName = located.filter((e) => e.layer.name === lastSeg)
  if (byName.length === 1) return byName[0].layer

  if (loose.length > 1) return loose[0].layer
  return undefined
}

/**
 * 拿一张可发给 AI 视觉分析的合成图（PNG dataURL）。
 *
 * 优先用当前图层树**实时合成**（反映重命名 / 合并 / 显隐等编辑后的真实状态），
 * 重渲失败时退回 parse 阶段从 PSD 文件里读到的 psd.canvas。
 *
 * 为什么不只用 doc.compositeImage：ag-psd 给的 psd.canvas 来自 PSD 文件
 * 里**保存的合成图**，有些导出环境（Photoshop 没勾「最大兼容」、Affinity /
 * Krita 之类的第三方导出）会写一张全黑或全透明的占位图。这时如果直接拿这个
 * 喂给 AI，等于让 AI 闭着眼睛工作。重渲是从每层 canvas 自己合的，layer 数据
 * 本身没问题就一定能出图。
 */
export function getDocumentCompositeForAI(doc: PsdDocument): string | undefined {
  try {
    const rendered = renderDocumentComposite(doc.layers, doc.width, doc.height)
    if (rendered) return rendered
  } catch (err) {
    console.warn('[getDocumentCompositeForAI] 重渲失败，回退到 PSD 自带合成图:', err)
  }
  return doc.compositeImage
}

/**
 * 把图层树渲染成给 AI 看的文本树。每行结尾的 «...» 是该图层的
 * 唯一定位路径 —— AI 必须原样复制它作为建议的 target。
 */
export function layersToTextTree(layers: LayerInfo[]): string {
  const located = buildLocatedLayers(layers)
  let result = ''
  for (const { layer, locator, depth } of located) {
    const prefix = '  '.repeat(depth)
    const typeIcon =
      layer.type === 'group'
        ? '📁'
        : layer.type === 'text'
        ? '📝'
        : layer.type === 'shape'
        ? '⬡'
        : '🖼️'
    const visibilityIcon = layer.visible ? '👁️' : '🚫'
    result += `${prefix}${typeIcon} ${visibilityIcon} ${layer.name} (${layer.width}x${layer.height})  «${locator}»\n`
  }
  return result
}

export function countLayers(layers: LayerInfo[]): number {
  return flattenLayers(layers).length
}

/**
 * 检查图层是否应该显示（考虑父图层的可见性）
 * 如果父图层不可见，子图层也不可见
 */
export function isLayerEffectivelyVisible(layer: LayerInfo): boolean {
  if (!layer.visible) return false
  if (layer.parent) {
    return isLayerEffectivelyVisible(layer.parent)
  }
  return true
}

/** PSD / ag-psd 混合模式字符串 → canvas globalCompositeOperation */
const BLEND_MODE_MAP: Record<string, GlobalCompositeOperation> = {
  normal: 'source-over',
  'pass through': 'source-over',
  dissolve: 'source-over',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  darken: 'darken',
  lighten: 'lighten',
  'color dodge': 'color-dodge',
  'linear dodge': 'lighter',
  'color burn': 'color-burn',
  'hard light': 'hard-light',
  'soft light': 'soft-light',
  difference: 'difference',
  exclusion: 'exclusion',
  hue: 'hue',
  saturation: 'saturation',
  color: 'color',
  luminosity: 'luminosity',
}

function blankCanvas(w: number, h: number): HTMLCanvasElement {
  return createCanvas(w, h)
}

/** 把单个图层（含子树、含图层样式）画到目标 ctx 上 */
function drawLayerToCtx(
  ctx: CanvasRenderingContext2D,
  layer: LayerInfo,
  width: number,
  height: number
): void {
  if (layer.visible === false) return
  const opacity = typeof layer.opacity === 'number' ? layer.opacity : 1
  if (opacity <= 0) return
  const blend = BLEND_MODE_MAP[layer.blendMode ?? 'normal'] ?? 'source-over'
  const effects = layer.originalLayer?.effects
  const layerHasEffects = hasRenderableEffects(effects)

  // 把当前 styled 画布按本图层的不透明度 / 混合模式贴到目标 ctx
  const blit = (styled: HTMLCanvasElement): void => {
    ctx.save()
    ctx.globalAlpha = opacity
    ctx.globalCompositeOperation = blend
    ctx.drawImage(styled, 0, 0)
    ctx.restore()
  }

  if (layer.children && layer.children.length > 0) {
    // 组的透明度 / 混合模式非默认、或组本身带图层样式时，先把子树合成到
    // 离屏画布，再整体应用样式 / 贴回；否则子层直接逐个画到当前 ctx。
    const needIsolation = opacity < 1 || blend !== 'source-over' || layerHasEffects
    if (needIsolation) {
      const off = blankCanvas(width, height)
      const offCtx = off.getContext('2d')
      if (!offCtx) return
      for (const child of layer.children) {
        drawLayerToCtx(offCtx, child, width, height)
      }
      blit(layerHasEffects ? applyLayerEffects(off, effects!, width, height) : off)
    } else {
      for (const child of layer.children) {
        drawLayerToCtx(ctx, child, width, height)
      }
    }
    return
  }

  const src = layer.originalLayer?.canvas as HTMLCanvasElement | undefined
  if (!src || src.width === 0 || src.height === 0) return

  if (layerHasEffects) {
    // 图层样式（投影 / 描边 / 内阴影…）不在 src 像素里，需要单独重算。
    // 先把裸像素放到文档坐标系的内容画布，再叠加样式。
    const content = blankCanvas(width, height)
    content.getContext('2d')?.drawImage(src, Math.round(layer.left), Math.round(layer.top))
    blit(applyLayerEffects(content, effects!, width, height))
    return
  }

  ctx.save()
  ctx.globalAlpha = opacity
  ctx.globalCompositeOperation = blend
  ctx.drawImage(src, Math.round(layer.left), Math.round(layer.top))
  ctx.restore()
}

/**
 * 把一组子图层（子树，含各自的图层样式 / 矢量渲染）合成到一张
 * 指定尺寸的画布上并返回。导出阶段「拍平带样式的图层组」时复用它，
 * 这样组里嵌套的子层样式、子组样式都会被忠实地合成进像素。
 */
export function compositeLayers(
  layers: LayerInfo[],
  width: number,
  height: number
): HTMLCanvasElement {
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  for (const layer of layers) {
    drawLayerToCtx(ctx, layer, width, height)
  }
  return canvas
}

/**
 * 把当前图层树重新合成为一张文档尺寸的预览图（dataURL）。
 * 重命名 / 合并 / 删除 / 显隐等修改都会立即反映出来。
 * 注意：单层 canvas 不含 Photoshop 图层样式（投影、描边等），
 * 因此重渲结果可能与原始合成图在效果上略有差异。
 */
export function renderDocumentComposite(
  layers: LayerInfo[],
  width: number,
  height: number
): string | undefined {
  if (width <= 0 || height <= 0) return undefined
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) return undefined
  // layers[0] 是最底层，按数组顺序自底向上绘制
  for (const layer of layers) {
    drawLayerToCtx(ctx, layer, width, height)
  }
  return canvas.toDataURL('image/png')
}
