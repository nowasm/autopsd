/**
 * 导出前的「栅格化 / 烘焙」工具。
 *
 * 目标：让导出的 PSD 只剩干净的像素图层 ——
 *  - 矢量图层（形状）→ 直接采用 ag-psd 解析出的栅格像素，丢掉矢量数据；
 *  - 启用了图层样式（投影 / 描边 / 内阴影 / 外发光 / 颜色叠加…）的图层 →
 *    把样式合成进像素，再丢掉 effects；
 *  - 仅含未启用样式的图层 → 直接丢掉 effects。
 *
 * 本模块负责其中「把样式烘焙进像素」这一步，并把结果裁剪成紧凑边界框，
 * 返回新的画布与它在文档坐标系里的 left/top/right/bottom。
 */
import type { LayerEffectsInfo } from 'ag-psd'
import { createCanvas } from '../canvas/factory'
import { applyLayerEffects, effectsPadding } from './effects'

type Cv = HTMLCanvasElement

/** 烘焙结果：紧凑裁剪后的像素画布 + 它在文档坐标系里的边界 */
export interface RasterResult {
  canvas: Cv
  left: number
  top: number
  right: number
  bottom: number
}

/** 扫描画布 alpha，求非透明像素的紧凑包围盒；全透明返回 null */
function tightBounds(
  canvas: Cv
): { x: number; y: number; w: number; h: number } | null {
  const w = canvas.width
  const h = canvas.height
  if (w <= 0 || h <= 0) return null
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const { data } = ctx.getImageData(0, 0, w, h)

  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // alpha 通道：每像素 4 字节，偏移 +3
      if (data[(y * w + x) * 4 + 3] !== 0) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < minX || maxY < minY) return null
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

/**
 * 把「内容画布 content（已是文档/扩边坐标系的一张完整画布）」连同启用的
 * 图层样式烘焙成一张紧凑裁剪的像素画布。
 *
 * @param content  文档尺寸（外扩 pad 后）的内容画布，裸像素已画在正确位置
 * @param effects  图层样式
 * @param pad      content 相对文档原点向四周外扩的像素数（用于换算回文档坐标）
 */
function bakeContent(content: Cv, effects: LayerEffectsInfo, pad: number): RasterResult | null {
  const styled = applyLayerEffects(content, effects, content.width, content.height)
  const box = tightBounds(styled)
  if (!box) return null
  const out = createCanvas(box.w, box.h)
  out.getContext('2d')?.drawImage(styled, -box.x, -box.y)
  const left = box.x - pad
  const top = box.y - pad
  return { canvas: out, left, top, right: left + box.w, bottom: top + box.h }
}

/**
 * 烘焙单个叶子图层：裸像素 src（位于文档坐标 left/top）+ 启用样式 → 紧凑像素画布。
 */
export function rasterizeLeafEffects(
  src: Cv,
  effects: LayerEffectsInfo,
  left: number,
  top: number,
  docWidth: number,
  docHeight: number
): RasterResult | null {
  const pad = effectsPadding(effects)
  const content = createCanvas(docWidth + pad * 2, docHeight + pad * 2)
  content
    .getContext('2d')
    ?.drawImage(src, Math.round(left) + pad, Math.round(top) + pad)
  return bakeContent(content, effects, pad)
}

/**
 * 烘焙图层组：已合成好的子树内容画布 content（文档尺寸）+ 组自身启用样式
 * → 紧凑像素画布。组样式可能向外溢出，这里也补一圈外扩边距重画。
 */
export function rasterizeGroupEffects(
  content: Cv,
  effects: LayerEffectsInfo,
  docWidth: number,
  docHeight: number
): RasterResult | null {
  const pad = effectsPadding(effects)
  if (pad === 0) {
    return bakeContent(content, effects, 0)
  }
  // 把已是文档尺寸的 content 居中放进外扩画布
  const padded = createCanvas(docWidth + pad * 2, docHeight + pad * 2)
  padded.getContext('2d')?.drawImage(content, pad, pad)
  return bakeContent(padded, effects, pad)
}

/** 仅裁剪一张文档尺寸画布到紧凑边界（组无启用样式、单纯拍平时用） */
export function cropToContent(content: Cv): RasterResult | null {
  const box = tightBounds(content)
  if (!box) return null
  const out = createCanvas(box.w, box.h)
  out.getContext('2d')?.drawImage(content, -box.x, -box.y)
  return { canvas: out, left: box.x, top: box.y, right: box.x + box.w, bottom: box.y + box.h }
}
