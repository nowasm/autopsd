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

  // 把整段文字按字形覆盖解析成 runs（逐字形回退）：中文落 Noto、拉丁落 Oswald、
  // 符号(如 ▸)落到能渲染它的字体。解析不到才退回「家族名 + fauxBold」。
  const runs = resolveFont?.(info.fontFamilies, info.fontWeight, info.italic, info.text) ?? null
  const wantBold = info.fontWeight >= 600

  const faux = (weightClass: number, faceItalic: boolean) => ({
    fauxBold: wantBold && weightClass < 550,
    fauxItalic: info.italic && !faceItalic,
  })

  const tracking = fontSize > 0 ? Math.round((info.letterSpacingPx * scale * 1000) / fontSize) : 0
  const baseFill = { r: c.r, g: c.g, b: c.b }

  let style: LayerTextData['style']
  let styleRuns: LayerTextData['styleRuns']
  if (runs && runs.length > 0) {
    const r0 = runs[0]
    style = {
      font: { name: r0.psName },
      fontSize,
      fillColor: baseFill,
      ...faux(r0.weightClass, r0.italic),
      autoLeading: true,
      tracking,
    }
    if (runs.length > 1) {
      styleRuns = runs.map((r) => ({
        length: r.length,
        style: {
          font: { name: r.psName },
          fontSize,
          fillColor: baseFill,
          ...faux(r.weightClass, r.italic),
          autoLeading: true,
          tracking,
        },
      }))
    }
  } else {
    style = {
      font: { name: pickFontName(info.fontFamilies, info.text) },
      fontSize,
      fillColor: baseFill,
      fauxBold: wantBold,
      fauxItalic: info.italic,
      autoLeading: true,
      tracking,
    }
  }

  // 经验校正：对照 Photoshop 实际导出测得，PS 渲染**大号中文 Noto 点文字**时，
  // 首行基线会比锚点偏高约 0.18em（小字号≈0，fs21~23 约高 4px；拉丁字体不受影响）。
  // 把锚点相应下移，让 PS 落到正确基线。预览仍按原基线绘制，保持浏览器一致。
  const psBaselineFix = hasCjk(info.text) && fontSize >= 18 ? Math.round(fontSize * 0.18) : 0

  // 单行：用「点文字」锚定到首行基线 —— PS 点文字的 transform ty 就是基线，无行距
  // 歧义，位置与浏览器一致。多行：回退 box 文字（支持换行），transform 落在盒顶。
  const textData: LayerTextData = info.singleLine
    ? {
        text: info.text,
        orientation: 'horizontal',
        transform: [1, 0, 0, 1, left, baseline + psBaselineFix],
        antiAlias: 'smooth',
        style,
        ...(styleRuns ? { styleRuns } : {}),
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
        ...(styleRuns ? { styleRuns } : {}),
        paragraphStyle: { justification: toJustification(info.textAlign) },
      }

  // 预览像素按浏览器真实首行基线绘制，使「拍平预览」与栅格版/浏览器对齐
  const baselineLocal = baseline - top
  const preview = renderPreview(info, scale, w, h, baselineLocal)
  return { textData, preview }
}

/** 预览像素：按真实基线绘制（仅占位，PS 会按文字数据重排）。 */
function renderPreview(
  info: TextInfo,
  scale: number,
  w: number,
  h: number,
  baselineLocal: number
): CanvasLike {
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
  // 预览也附上广覆盖兜底字体，让 napi 对中文/符号/缺字字符逐字形回退
  //（与 PSD styleRuns 的字体回退一致）：CJK→雅黑/宋体，符号→Segoe UI Symbol。
  const families = [
    ...info.fontFamilies,
    'Microsoft YaHei',
    'SimSun',
    'Segoe UI Symbol',
    'Segoe UI',
    'Arial Unicode MS',
    'Arial',
  ]
  const familyList = families.map((f) => `"${f}"`).join(', ')
  ctx.font = `${italic}${weight} ${fontSizeCss}px ${familyList}`
  // 用满 alpha 绘制 —— 颜色的透明度由「图层 opacity」承载（见 layering），
  // 这里再乘一遍会双重变暗（灰色文字会过淡，看起来灰色效果没还原）。
  ctx.fillStyle = `rgb(${info.color.r}, ${info.color.g}, ${info.color.b})`
  ctx.textBaseline = 'alphabetic'
  // 应用字间距（letter-spacing）—— 否则预览看起来比原稿窄
  if (info.letterSpacingPx) {
    try {
      ;(ctx as unknown as { letterSpacing: string }).letterSpacing = `${info.letterSpacingPx}px`
    } catch {
      /* 老版本 napi 不支持则忽略 */
    }
  }

  // 单行文字不换行（盒子就是它的紧贴包围盒）；只有多行文字才按词折行。
  const lines: string[] = []
  if (info.singleLine) {
    lines.push(info.text)
  } else {
    let cur = ''
    for (const word of info.text.split(' ')) {
      const trial = cur ? `${cur} ${word}` : word
      if (ctx.measureText(trial).width > cw && cur) {
        lines.push(cur)
        cur = word
      } else cur = trial
    }
    if (cur) lines.push(cur)
  }

  // 文字盒已是紧贴文字的实际包围盒，左对齐到 0 即与浏览器位置一致；首行基线
  // 用浏览器测得的 baselineLocal，多行依次叠加行高。
  let y = baselineLocal / scale
  for (const line of lines) {
    ctx.fillText(line, 0, y)
    y += lineHeightCss
  }
  return canvas
}
