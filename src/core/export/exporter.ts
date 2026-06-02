import { writePsd, type Layer as AgPsdLayer, type Psd as AgPsd } from 'ag-psd'
import type { PsdDocument, LayerInfo } from '../psd/types'
import { hasRenderableEffects } from '../psd/effects'
import { compositeLayers } from '../psd/parser'
import {
  rasterizeLeafEffects,
  rasterizeGroupEffects,
  type RasterResult,
} from '../psd/rasterize'

type Cv = HTMLCanvasElement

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
 *
 * 「干净像素层」策略（始终生效）：导出时把图层规整为纯像素图层 ——
 *  - 矢量图层（形状）丢掉矢量数据，采用其栅格像素；
 *  - 启用了图层样式的图层 / 组,把样式合成进像素后丢掉 effects
 *    （带启用样式的组会被拍平为单个像素图层）；
 *  - 仅含未启用样式的图层,直接丢掉 effects。
 * 这样输出的 PSD 不再依赖 Photoshop 实时合成矢量 / 样式,是干净的像素结果。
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
    children: document.layers.map((layer) =>
      rebuildPsdLayer(layer, document.width, document.height)
    ),
  }

  const buffer = writePsd(psdData)
  return new Blob([buffer], { type: 'application/octet-stream' })
}

/** 清掉矢量与图层样式相关字段,使图层退化为纯像素层 */
function stripVectorAndEffects(layer: AgPsdLayer): void {
  delete layer.effects
  delete layer.vectorMask
  delete layer.vectorStroke
  delete layer.vectorFill
  delete layer.vectorOrigination
}

/**
 * 把烘焙 / 裁剪后的像素结果写回 ag-psd 图层,并清掉所有会让 Photoshop
 * 再次「实时合成」的字段（矢量 / 样式 / 文本 / 蒙版 / 子层）。
 * 蒙版一并丢弃：合成时本就没有应用蒙版,保留它会对烘焙好的像素二次裁剪。
 */
function applyRaster(layer: AgPsdLayer, raster: RasterResult): void {
  layer.canvas = raster.canvas
  delete layer.imageData
  layer.left = raster.left
  layer.top = raster.top
  layer.right = raster.right
  layer.bottom = raster.bottom
  delete layer.children
  delete layer.text
  delete layer.mask
  // 原对象若是图层组,会带「打开文件夹」分隔符(lsct);不清掉的话 ag-psd 仍把它
  // 当成组写出 open 标记,使后续图层被错误地嵌进来。拍平为像素层必须移除它。
  delete layer.sectionDivider
  stripVectorAndEffects(layer)
}

/** 该图层本身是不是文本图层（带 ag-psd text 数据） */
function isTextLayer(layer: LayerInfo): boolean {
  return !!layer.originalLayer?.text
}

/** 该图层子树里是否存在任何文本图层 —— 用于判定组能否被拍平 */
function containsText(layer: LayerInfo): boolean {
  if (isTextLayer(layer)) return true
  return (layer.children ?? []).some((child) => containsText(child))
}

function rebuildPsdLayer(layer: LayerInfo, docWidth: number, docHeight: number): AgPsdLayer {
  // 用原始 ag-psd 图层做基底，保留 text / vectorMask / effects / mask 等所有
  // 原生字段；只覆盖我们在 UI 里改过的几项，再按「干净像素层」策略规整。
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

  const effects = layer.originalLayer?.effects
  // 只有「启用且可渲染」的样式才需要烘焙；hasRenderableEffects 已含启用判断
  const needBake = hasRenderableEffects(effects)
  const isGroup = !!(layer.children && layer.children.length > 0)

  if (isGroup) {
    // 文本图层任何情况下都不能被栅格化 —— 拍平会把组里的文字合成成像素，
    // 所以只要组的子树里含文本，就保留组结构、不拍平、也不动组自身样式
    //（无法烘焙又不能丢，保留为可编辑），仅递归处理各子层。
    const hasText = containsText(layer)
    if (needBake && !hasText) {
      // 带启用样式且不含文本的组：合成子树 → 烘焙组样式 → 拍平为单个像素图层
      const content = compositeLayers(layer.children!, docWidth, docHeight)
      const raster = rasterizeGroupEffects(content, effects!, docWidth, docHeight)
      if (raster) {
        applyRaster(psdLayer, raster)
        // 组默认的 'pass through' 混合模式对普通像素层无意义，拍平后退回 normal
        if (psdLayer.blendMode === 'pass through') psdLayer.blendMode = 'normal'
        return psdLayer
      }
      // 烘焙失败（全透明等）则退回保留结构
    }
    // 保留组结构，递归处理子层。不含文本时顺便清掉组自身残留样式；
    // 含文本时保留组样式（避免在无法烘焙的前提下丢失视觉）。
    if (!hasText) stripVectorAndEffects(psdLayer)
    psdLayer.children = layer.children!.map((child) =>
      rebuildPsdLayer(child, docWidth, docHeight)
    )
    return psdLayer
  }

  // 叶子层不能保留来自原图（可能是组）的 children 字段
  delete psdLayer.children

  // 文本图层：无条件原样保留，绝不栅格化、绝不清样式。
  if (isTextLayer(layer)) {
    return psdLayer
  }

  const src = layer.originalLayer?.canvas as Cv | undefined
  if (needBake && src && src.width > 0 && src.height > 0) {
    // 启用了样式：把样式烘焙进像素，得到紧凑裁剪的新画布
    const raster = rasterizeLeafEffects(
      src,
      effects!,
      layer.left,
      layer.top,
      docWidth,
      docHeight
    )
    if (raster) {
      applyRaster(psdLayer, raster)
      return psdLayer
    }
  }

  // 没有启用样式（或没有像素可烘焙）：保留原像素，仅清掉矢量 + 样式字段。
  // 矢量图层在此退化为纯像素层；未启用的样式被一并清除。
  stripVectorAndEffects(psdLayer)
  return psdLayer
}
