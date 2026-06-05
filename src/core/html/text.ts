/**
 * 从 capture 抽取的 TextInfo 构造 ag-psd 可编辑文字层 + 一张预览像素画布。
 *
 * 配合 writePsd 的 invalidateTextLayers:true —— Photoshop 打开时按字符重排，预览
 * 像素只是占位。不支持多段内联样式（整段同字体/字号/颜色，MVP 限制）。
 */
import type { LayerTextData, Justification } from 'ag-psd'
import { createCanvas, type CanvasLike } from '../canvas/factory'
import type { TextInfo, FontResolver } from './layout-types'

/** 文字是否含 CJK / 日韩字符（这些字形 Latin 显示字体通常没有，需要回退到 CJK 字体） */
function hasCjk(text: string): boolean {
  return /[぀-ヿ㐀-鿿가-힯豈-﫿＀-￯]/.test(text)
}

/** 像 CJK 字体的家族名（用于在回退链里挑一个能渲染中日韩的字体） */
const CJK_FONT_RE = /(\bSC\b|\bTC\b|\bJP\b|\bKR\b|Noto|Hei|Song|Ming|Gothic|Mincho|PingFang|YaHei|Han|思源|黑体|宋体|微软雅黑|苹方)/i

/**
 * 给 ag-psd 文字层挑一个**单一**字体名（PSD 文字层不支持回退链）：
 * 文字含 CJK 且回退链里有 CJK 字体时用它，否则用首选字体。
 * 这修掉了「标题 font-family: Oswald, Noto Sans SC，中文落到 Latin 字体变方块」的问题。
 */
function pickFontName(families: string[], text: string): string {
  if (families.length === 0) return 'sans-serif'
  if (hasCjk(text)) {
    const cjk = families.find((f) => CJK_FONT_RE.test(f))
    if (cjk) return cjk
  }
  return families[0]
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
  heightPx: number,
  baseline: number,
  resolveFont?: FontResolver
): TextBuildResult {
  const fontSize = info.fontSizePx * scale
  const w = Math.max(1, Math.round(widthPx))
  const h = Math.max(1, Math.round(heightPx))
  const c = info.color

  // 含 CJK 时把 CJK 字体提到回退链最前 —— 否则会选到只有拉丁字形的首选字体
  //（如标题 Oswald），中文落到没字形的字体上。
  let fams = info.fontFamilies
  if (hasCjk(info.text)) {
    const cjk = info.fontFamilies.filter((f) => CJK_FONT_RE.test(f))
    if (cjk.length) fams = [...cjk, ...info.fontFamilies.filter((f) => !CJK_FONT_RE.test(f))]
  }

  // 优先用字体索引解析出该字重的确切字体面（PostScript 名）—— PS 会选到真实字重，
  // 不再用 faux bold 凑（那会像描了一圈边）。解析不到才退回「家族名 + fauxBold」。
  const face = resolveFont?.(fams, info.fontWeight, info.italic) ?? null
  const fontName = face?.psName ?? pickFontName(info.fontFamilies, info.text)
  // 命中真实字重就不再 faux；只有「想要粗体但只找到细体」时才补 faux
  const fauxBold = face ? info.fontWeight >= 600 && face.weightClass < 550 : info.fontWeight >= 600
  const fauxItalic = face ? info.italic && !face.italic : info.italic

  const style: LayerTextData['style'] = {
    font: { name: fontName },
    fontSize,
    fillColor: { r: c.r, g: c.g, b: c.b },
    fauxBold,
    fauxItalic,
    autoLeading: true,
    tracking: fontSize > 0 ? Math.round((info.letterSpacingPx * scale * 1000) / fontSize) : 0,
  }

  // 单行：用「点文字」锚定到首行基线 —— PS 点文字的 transform ty 就是基线，无行距
  // 歧义，位置与浏览器一致。多行：回退 box 文字（支持换行），transform 落在盒顶。
  const textData: LayerTextData = info.singleLine
    ? {
        text: info.text,
        orientation: 'horizontal',
        transform: [1, 0, 0, 1, left, baseline],
        antiAlias: 'smooth',
        style,
        paragraphStyle: { justification: 'left' },
      }
    : {
        text: info.text,
        orientation: 'horizontal',
        shapeType: 'box',
        boxBounds: [0, 0, w, h],
        transform: [1, 0, 0, 1, left, top],
        antiAlias: 'smooth',
        style,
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
  // 字体名必须加引号 —— napi-canvas 解析 font 简写时，不加引号的多词字体名
  // （如 Noto Sans SC）会解析失败、回退到默认字体导致中文渲染成方块。
  // 用完整回退链，让 napi 逐字形回退（Latin 用 Oswald、中文回退到 Noto Sans SC）。
  const familyList = info.fontFamilies.map((f) => `"${f}"`).join(', ')
  ctx.font = `${italic}${weight} ${fontSizeCss}px ${familyList}`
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
