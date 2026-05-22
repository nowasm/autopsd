import { readPsd, type Layer as AgPsdLayer, type Psd as AgPsd } from 'ag-psd'
import type { LayerInfo, PsdDocument } from './types'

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

  const thumbCanvas = document.createElement('canvas')
  thumbCanvas.width = thumbWidth
  thumbCanvas.height = thumbHeight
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
    opacity: layer.opacity !== undefined ? layer.opacity / 255 : 1,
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

export async function parsePsdFile(file: File): Promise<PsdDocument> {
  // Reset layer ID counter for each new file
  layerIdCounter = 0

  const arrayBuffer = await file.arrayBuffer()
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
    fileName: file.name,
  }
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

export function layersToTextTree(layers: LayerInfo[], indent = 0): string {
  let result = ''
  const prefix = '  '.repeat(indent)

  for (const layer of layers) {
    const typeIcon =
      layer.type === 'group'
        ? '📁'
        : layer.type === 'text'
        ? '📝'
        : layer.type === 'shape'
        ? '⬡'
        : '🖼️'
    const visibilityIcon = layer.visible ? '👁️' : '🚫'

    result += `${prefix}${typeIcon} ${visibilityIcon} ${layer.name} (${layer.width}x${layer.height})\n`

    if (layer.children && layer.children.length > 0) {
      result += layersToTextTree(layer.children, indent + 1)
    }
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
