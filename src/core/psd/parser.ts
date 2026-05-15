import { readPsd, writePsd, type Layer as AgPsdLayer, type Psd as AgPsd } from 'ag-psd'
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

/**
 * 更新组节点的边界为其所有子节点的合并边界
 */
function updateGroupBounds(layer: LayerInfo): LayerInfo {
  if (layer.children && layer.children.length > 0) {
    // 先递归更新子节点
    const updatedChildren = layer.children.map(updateGroupBounds)
    
    // 计算子节点的合并边界
    const bounds = calculateLayerBounds({ ...layer, children: updatedChildren })
    
    return {
      ...layer,
      children: updatedChildren,
      left: bounds.left,
      top: bounds.top,
      right: bounds.right,
      bottom: bounds.bottom,
      width: bounds.right - bounds.left,
      height: bounds.bottom - bounds.top,
    }
  }
  return layer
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
  // 清除缓存
  clearCompositeImageCache()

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

/**
 * 递归设置图层及其子图层的hidden属性
 */
function setLayerHidden(layer: AgPsdLayer, hidden: boolean) {
  layer.hidden = hidden
  if (layer.children) {
    layer.children.forEach((child) => setLayerHidden(child, hidden))
  }
}

/**
 * 根据图层可见性动态生成composite image
 * 使用writePsd重新生成composite image（考虑性能，使用缓存）
 */
let compositeImageCache: {
  key: string
  image: string
} | null = null

/**
 * 根据图层可见性动态生成composite image
 * 使用Canvas手动合成可见图层
 */
export function generateCompositeImageWithVisibility(
  psdDocument: PsdDocument
): string | undefined {
  if (!psdDocument.originalPsd.canvas) {
    return psdDocument.compositeImage
  }

  try {
    // 检查是否所有图层都可见（初始状态）
    const allLayers = flattenLayers(psdDocument.layers)
    const allVisible = allLayers.every((layer) => isLayerEffectivelyVisible(layer))
    
    // 如果所有图层都可见，直接使用原始composite image
    if (allVisible && psdDocument.compositeImage) {
      return psdDocument.compositeImage
    }

    // 生成缓存key（基于所有图层的可见性状态）
    const visibilityKey = (() => {
      return allLayers
        .map((layer) => `${layer.id}:${isLayerEffectivelyVisible(layer) ? '1' : '0'}`)
        .sort()
        .join(',')
    })()

    // 检查缓存
    if (compositeImageCache && compositeImageCache.key === visibilityKey) {
      return compositeImageCache.image
    }

    // 使用与原始 composite image 相同的尺寸来保持一致性
    // 如果有 compositeImageSize，使用它；否则使用文档尺寸
    const width = psdDocument.compositeImageSize?.width ?? psdDocument.width
    const height = psdDocument.compositeImageSize?.height ?? psdDocument.height
    
    // 计算文档坐标到 canvas 坐标的缩放比例
    const scaleX = width / psdDocument.width
    const scaleY = height / psdDocument.height

    // 创建新的canvas来合成可见图层
    const compositeCanvas = document.createElement('canvas')
    compositeCanvas.width = width
    compositeCanvas.height = height
    const ctx = compositeCanvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) {
      return psdDocument.compositeImage
    }

    // 先清空canvas（透明背景）
    ctx.clearRect(0, 0, width, height)

    // 获取所有图层（从底层到顶层，保持原始顺序）
    // 注意：flattenLayers返回的顺序是从上到下，我们需要反转
    const layersToDraw = allLayers.filter((layer) => isLayerEffectivelyVisible(layer))

    // 从底层到顶层绘制可见图层
    for (const layer of layersToDraw) {
      // 跳过组图层（只处理实际内容图层）
      if (layer.type === 'group') {
        continue
      }

      const layerCanvas = layerToCanvas(layer.originalLayer)
      if (!layerCanvas || layer.width <= 0 || layer.height <= 0) {
        continue
      }

      ctx.save()

      // 设置透明度 - 为了确保图层清晰可见，忽略原始透明度设置
      // 如果图层可见，就以完全不透明的方式显示
      ctx.globalAlpha = 1.0

      // 设置混合模式
      const blendMode = layer.blendMode || 'normal'
      if (blendMode !== 'normal' && blendMode !== 'source-over') {
        // 尝试设置混合模式（某些模式可能不支持）
        try {
          ctx.globalCompositeOperation = blendMode as GlobalCompositeOperation
        } catch (e) {
          // 如果混合模式不支持，使用默认值
          ctx.globalCompositeOperation = 'source-over'
        }
      }

      // 绘制图层canvas到指定位置
      // 使用原始图层的位置信息，因为 layer.left/top 可能已经被组边界更新覆盖
      const originalLayer = layer.originalLayer
      const originalLeft = originalLayer.left ?? 0
      const originalTop = originalLayer.top ?? 0
      const originalRight = originalLayer.right ?? originalLeft
      const originalBottom = originalLayer.bottom ?? originalTop
      
      const sourceWidth = layerCanvas.width
      const sourceHeight = layerCanvas.height
      // 应用缩放比例，确保绘制位置与原始 composite image 保持一致
      const destLeft = originalLeft * scaleX
      const destTop = originalTop * scaleY
      const destWidth = (originalRight - originalLeft) * scaleX
      const destHeight = (originalBottom - originalTop) * scaleY

      if (sourceWidth > 0 && sourceHeight > 0 && destWidth > 0 && destHeight > 0) {
        ctx.drawImage(
          layerCanvas,
          0,
          0,
          sourceWidth,
          sourceHeight,
          destLeft,
          destTop,
          destWidth,
          destHeight
        )
      }

      ctx.restore()
    }

    const imageData = compositeCanvas.toDataURL('image/png')

    // 更新缓存
    compositeImageCache = {
      key: visibilityKey,
      image: imageData,
    }

    return imageData
  } catch (error) {
    console.error('Failed to generate composite image with visibility:', error)
    // 出错时返回原始composite image
    return psdDocument.compositeImage
  }
}

/**
 * 清除composite image缓存（当文档改变时调用）
 */
export function clearCompositeImageCache() {
  compositeImageCache = null
}