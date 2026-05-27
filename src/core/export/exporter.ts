import { writePsd, type Layer as AgPsdLayer, type Psd as AgPsd } from 'ag-psd'
import type { PsdDocument, LayerInfo } from '../psd/types'

/**
 * 将当前图层树重新写出为一个新的 PSD 文件。
 *
 * 字段保留策略：以 ag-psd 解析出的整张原 PSD 为基底,只覆盖我们编辑过的字段
 * (children + 文档尺寸 / 色彩模式)。这样 imageResources / engineData /
 * linkedFiles / filterMask / compositorUsed / 顶层 canvas / palette / artboards
 * 等 ag-psd 解析到但 autopsd 不感知的字段都原样跟着回去。
 *
 * 之前 exporter 只透传 width/height/channels/bitsPerChannel/colorMode/children
 * 5 个字段,把 imageResources 等全扔了 —— Photoshop 打开后能看,但保存时
 * (依赖 idsSeedNumber / engineData / linkedFiles 等元信息) 会报 "因为程序错误
 * 无法存储"。layer 级 rebuildPsdLayer 已经走 originalLayer 透传,这次把同样
 * 的策略推到 Psd 顶层。
 */
export async function exportPsd(document: PsdDocument): Promise<Blob> {
  const orig = document.originalPsd
  const psdData: AgPsd = {
    ...orig,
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
