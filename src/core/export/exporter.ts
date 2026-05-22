import { writePsd } from 'ag-psd'
import type { PsdDocument, LayerInfo } from '../psd/types'

/**
 * 将当前图层树重新写出为一个新的 PSD 文件。
 */
export async function exportPsd(document: PsdDocument): Promise<Blob> {
  const psdData = {
    width: document.width,
    height: document.height,
    channels: document.channels,
    bitsPerChannel: document.bitsPerChannel,
    colorMode: document.colorMode,
    children: document.layers.map((layer) => rebuildPsdLayer(layer)),
  }

  const buffer = writePsd(psdData)
  return new Blob([buffer], { type: 'application/octet-stream' })
}

function rebuildPsdLayer(layer: LayerInfo): ReturnType<typeof Object> {
  const psdLayer: Record<string, unknown> = {
    name: layer.name,
    hidden: !layer.visible,
    opacity: Math.round(layer.opacity * 255),
    blendMode: layer.blendMode,
    left: layer.left,
    top: layer.top,
    right: layer.right,
    bottom: layer.bottom,
  }

  if (layer.originalLayer?.canvas) {
    psdLayer.canvas = layer.originalLayer.canvas
  }

  if (layer.children && layer.children.length > 0) {
    psdLayer.children = layer.children.map((child) => rebuildPsdLayer(child))
  }

  return psdLayer
}
