/**
 * 从 computedStyle 构造 ag-psd 可编辑文字层数据，并渲染一张预览像素画布。
 *
 * 写出时配合 writePsd 的 invalidateTextLayers:true —— Photoshop 打开时会按
 * 文字数据重排，预览像素只是「打开前」的占位。多段内联样式不支持，取整段同一
 * 字体/字号/颜色（MVP 限制）。
 */
import type { LayerTextData, Justification } from 'ag-psd'
import { createCanvas, type CanvasLike } from '../canvas/factory'
import { parseCssColor } from './paint'
import type { LayoutNode } from './layout-types'

/** 取 font-family 列表里的第一个家族名，去掉引号 */
function firstFamily(fontFamily: string): string {
  const first = (fontFamily || '').split(',')[0] ?? ''
  return first.replace(/['"]/g, '').trim() || 'sans-serif'
}

function pxNumber(value: string, fallback = 0): number {
  const m = (value || '').match(/(-?[\d.]+)px/)
  return m ? parseFloat(m[1]) : fallback
}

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
 * @param node   文本叶子节点
 * @param scale  导出缩放
 * @param left   该层在 PSD 里的 left（已乘 scale）
 * @param top    该层在 PSD 里的 top（已乘 scale）
 */
export function buildText(
  node: LayoutNode,
  scale: number,
  left: number,
  top: number
): TextBuildResult {
  const st = node.style
  const family = firstFamily(st.fontFamily)
  const fontSizeCss = pxNumber(st.fontSize, 16)
  const fontSize = fontSizeCss * scale
  const weight = parseInt(st.fontWeight, 10) || (st.fontWeight === 'bold' ? 700 : 400)
  const italic = st.fontStyle === 'italic' || st.fontStyle === 'oblique'
  const color = parseCssColor(st.color)
  const lineHeightCss = pxNumber(st.lineHeight, fontSizeCss * 1.2)
  const tracking = pxNumber(st.letterSpacing, 0)

  const w = Math.max(1, Math.round(node.rect.width * scale))
  const h = Math.max(1, Math.round(node.rect.height * scale))

  const textData: LayerTextData = {
    text: applyTextTransform(node.ownText, st.textTransform),
    orientation: 'horizontal',
    shapeType: 'box',
    boxBounds: [0, 0, w, h],
    left,
    top,
    right: left + w,
    bottom: top + h,
    style: {
      font: { name: family },
      fontSize,
      fillColor: { r: color.r, g: color.g, b: color.b },
      fauxBold: weight >= 600,
      fauxItalic: italic,
      autoLeading: false,
      leading: lineHeightCss * scale,
      // CSS letter-spacing(px) → PS tracking 约为 px/fontSize*1000
      tracking: fontSize > 0 ? Math.round((tracking * scale * 1000) / fontSize) : 0,
    },
    paragraphStyle: {
      justification: toJustification(st.textAlign),
    },
  }

  const preview = renderPreview(node, scale, color)
  return { textData, preview }
}

function applyTextTransform(text: string, transform: string): string {
  switch ((transform || '').toLowerCase()) {
    case 'uppercase':
      return text.toUpperCase()
    case 'lowercase':
      return text.toLowerCase()
    case 'capitalize':
      return text.replace(/\b\w/g, (c) => c.toUpperCase())
    default:
      return text
  }
}

/** 渲染预览像素：在 rect 尺寸的画布里按 word-wrap 简单排版（仅占位用） */
function renderPreview(
  node: LayoutNode,
  scale: number,
  color: ReturnType<typeof parseCssColor>
): CanvasLike {
  const st = node.style
  const w = Math.max(1, Math.round(node.rect.width * scale))
  const h = Math.max(1, Math.round(node.rect.height * scale))
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D
  ctx.scale(scale, scale)

  const cw = node.rect.width
  const fontSizeCss = pxNumber(st.fontSize, 16)
  const lineHeightCss = pxNumber(st.lineHeight, fontSizeCss * 1.2)
  const weight = st.fontWeight || '400'
  const italic = st.fontStyle === 'italic' ? 'italic ' : ''
  const family = firstFamily(st.fontFamily)
  ctx.font = `${italic}${weight} ${fontSizeCss}px ${family}`
  ctx.fillStyle = `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a})`
  ctx.textBaseline = 'alphabetic'

  const text = applyTextTransform(node.ownText, st.textTransform)
  const words = text.split(' ')
  const lines: string[] = []
  let cur = ''
  for (const word of words) {
    const trial = cur ? `${cur} ${word}` : word
    if (ctx.measureText(trial).width > cw && cur) {
      lines.push(cur)
      cur = word
    } else {
      cur = trial
    }
  }
  if (cur) lines.push(cur)

  const align = (st.textAlign || 'left').toLowerCase()
  let y = fontSizeCss // 第一行基线近似
  for (const line of lines) {
    let x = 0
    if (align === 'center') x = (cw - ctx.measureText(line).width) / 2
    else if (align === 'right') x = cw - ctx.measureText(line).width
    ctx.fillText(line, x, y)
    y += lineHeightCss
  }
  return canvas
}
