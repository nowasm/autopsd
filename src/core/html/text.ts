/**
 * 从 capture 抽取的 TextInfo 构造 ag-psd 可编辑文字层 + 一张预览像素画布。
 *
 * 配合 writePsd 的 invalidateTextLayers:true —— Photoshop 打开时按字符重排，预览
 * 像素只是占位。不支持多段内联样式（整段同字体/字号/颜色，MVP 限制）。
 */
import type { LayerTextData, Justification } from 'ag-psd'
import { createCanvas, type CanvasLike } from '../canvas/factory'
import type { TextInfo } from './layout-types'

function toJustification(textAlign: string): Justification {
  switch ((textAlign || '').toLowerCase()) {
    case 'right':
      return 'right'
    case 'center':
      return 'center'
    case 'justify':
      return 'justify-left'
    default:
      return 'left'
  }
}

export interface TextBuildResult {
  textData: LayerTextData
  preview: CanvasLike
}

/**
 * @param info  文字样式信息（CSS px，未乘 scale）
 * @param scale 导出缩放
 * @param left/top 该层在 PSD 里的左上角（已乘 scale）
 * @param widthPx/heightPx 该层盒子尺寸（已乘 scale）
 */
export function buildText(
  info: TextInfo,
  scale: number,
  left: number,
  top: number,
  widthPx: number,
  heightPx: number
): TextBuildResult {
  const fontSize = info.fontSizePx * scale
  const w = Math.max(1, Math.round(widthPx))
  const h = Math.max(1, Math.round(heightPx))
  const c = info.color

  const textData: LayerTextData = {
    text: info.text,
    orientation: 'horizontal',
    shapeType: 'box',
    boxBounds: [0, 0, w, h],
    left,
    top,
    right: left + w,
    bottom: top + h,
    style: {
      font: { name: info.fontFamily },
      fontSize,
      fillColor: { r: c.r, g: c.g, b: c.b },
      fauxBold: info.fontWeight >= 600,
      fauxItalic: info.italic,
      autoLeading: false,
      leading: info.lineHeightPx * scale,
      tracking: fontSize > 0 ? Math.round((info.letterSpacingPx * scale * 1000) / fontSize) : 0,
    },
    paragraphStyle: { justification: toJustification(info.textAlign) },
  }

  const preview = renderPreview(info, scale, w, h)
  return { textData, preview }
}

/** 预览像素：在盒子里按 word-wrap 简单排版（仅占位，PS 会按文字数据重排）。 */
function renderPreview(info: TextInfo, scale: number, w: number, h: number): CanvasLike {
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D
  ctx.scale(scale, scale)

  const cw = w / scale
  const fontSizeCss = info.fontSizePx
  const lineHeightCss = info.lineHeightPx
  const weight = String(info.fontWeight)
  const italic = info.italic ? 'italic ' : ''
  ctx.font = `${italic}${weight} ${fontSizeCss}px ${info.fontFamily}`
  ctx.fillStyle = `rgba(${info.color.r}, ${info.color.g}, ${info.color.b}, ${info.color.a})`
  ctx.textBaseline = 'alphabetic'

  const words = info.text.split(' ')
  const lines: string[] = []
  let cur = ''
  for (const word of words) {
    const trial = cur ? `${cur} ${word}` : word
    if (ctx.measureText(trial).width > cw && cur) {
      lines.push(cur)
      cur = word
    } else cur = trial
  }
  if (cur) lines.push(cur)

  const align = (info.textAlign || 'left').toLowerCase()
  let y = fontSizeCss
  for (const line of lines) {
    let x = 0
    if (align === 'center') x = (cw - ctx.measureText(line).width) / 2
    else if (align === 'right') x = cw - ctx.measureText(line).width
    ctx.fillText(line, x, y)
    y += lineHeightCss
  }
  return canvas
}
