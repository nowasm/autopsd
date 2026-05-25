import { writePsd, type Layer as AgPsdLayer } from 'ag-psd'
import type { PsdDocument, LayerInfo } from '../psd/types'

/**
 * 将当前图层树重新写出为一个新的 PSD 文件。
 * 关键：保留原图层在 ag-psd 解析时拿到的所有字段（text / vectorMask / vectorStroke /
 * vectorFill / effects / mask / additionalProperties …），只覆盖我们改过的部分
 * （name / visible / opacity / blendMode / 位置 / children）。否则文字层会退化成
 * 像素层、形状层失去矢量信息、样式（投影 / 描边）全丢。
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

function rebuildPsdLayer(layer: LayerInfo): AgPsdLayer {
  // 用原始 ag-psd 图层做基底，保留 text / vectorMask / effects / mask 等所有
  // 原生字段；只覆盖我们在 UI 里改过的几项。
  const psdLayer: AgPsdLayer = { ...(layer.originalLayer ?? {}) }

  psdLayer.name = layer.name
  psdLayer.hidden = !layer.visible
  // ag-psd v29 期望 Layer.opacity ∈ [0, 1]，直接传递即可
  psdLayer.opacity = layer.opacity
  psdLayer.blendMode = layer.blendMode as AgPsdLayer['blendMode']
  psdLayer.left = layer.left
  psdLayer.top = layer.top
  psdLayer.right = layer.right
  psdLayer.bottom = layer.bottom

  if (layer.children && layer.children.length > 0) {
    psdLayer.children = layer.children.map((child) => rebuildPsdLayer(child))
  } else {
    // 叶子层不能保留来自原图（可能是组）的 children 字段
    delete psdLayer.children
  }

  return psdLayer
}
