/**
 * CSS box-shadow → ag-psd 图层样式（投影 / 内阴影）。
 *
 * 映射是近似的：CSS 的 spread 折进 size，angle 由 offset 反推。Photoshop 的
 * 角度约定与 CSS 不完全一致，作为 MVP 的视觉近似够用；真要像素级一致需要
 * 把阴影直接烘焙进像素（后续可做）。
 */
import type { LayerEffectsInfo, LayerEffectShadow } from 'ag-psd'
import { parseCssColor } from './paint'

interface ParsedShadow {
  inset: boolean
  dx: number
  dy: number
  blur: number
  spread: number
  color: { r: number; g: number; b: number; a: number }
}

/** 拆顶层逗号（rgba(...) 内的逗号不拆） */
function splitShadows(value: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of value) {
    if (ch === '(') depth++
    else if (ch === ')') depth--
    if (ch === ',' && depth === 0) {
      out.push(cur.trim())
      cur = ''
    } else cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

function parseOne(s: string): ParsedShadow | null {
  let str = s.trim()
  const inset = /(^|\s)inset(\s|$)/i.test(str)
  str = str.replace(/(^|\s)inset(\s|$)/i, ' ').trim()

  // 抽出颜色（rgb/rgba/#hex），剩下的就是数值
  let color = { r: 0, g: 0, b: 0, a: 1 }
  const colorMatch = str.match(/rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}/)
  if (colorMatch) {
    color = parseCssColor(colorMatch[0])
    str = str.replace(colorMatch[0], ' ')
  }

  const nums = str.match(/-?[\d.]+px/g)
  if (!nums || nums.length < 2) return null
  const v = nums.map((n) => parseFloat(n))
  return {
    inset,
    dx: v[0],
    dy: v[1],
    blur: v[2] ?? 0,
    spread: v[3] ?? 0,
    color,
  }
}

function toShadow(p: ParsedShadow, scale: number): LayerEffectShadow {
  const distance = Math.round(Math.hypot(p.dx, p.dy) * scale)
  // CSS offset (右为 +x, 下为 +y) → PS 角度（近似）。光源方向与阴影偏移相反。
  const angle = Math.round((Math.atan2(-p.dy, -p.dx) * 180) / Math.PI)
  const size = Math.round((p.blur + Math.max(0, p.spread)) * scale)
  return {
    color: { r: p.color.r, g: p.color.g, b: p.color.b },
    opacity: p.color.a,
    distance: { units: 'Pixels', value: distance },
    angle,
    size: { units: 'Pixels', value: size },
    enabled: true,
    useGlobalLight: false,
  }
}

/** 把 CSS box-shadow 字符串转成 ag-psd effects；无有效阴影返回 undefined。 */
export function mapBoxShadow(boxShadow: string, scale: number): LayerEffectsInfo | undefined {
  if (!boxShadow || boxShadow === 'none') return undefined
  const parts = splitShadows(boxShadow)
  const drop: LayerEffectShadow[] = []
  const inner: LayerEffectShadow[] = []
  for (const part of parts) {
    const p = parseOne(part)
    if (!p || p.color.a <= 0) continue
    ;(p.inset ? inner : drop).push(toShadow(p, scale))
  }
  if (drop.length === 0 && inner.length === 0) return undefined
  const fx: LayerEffectsInfo = {}
  if (drop.length) fx.dropShadow = drop
  if (inner.length) fx.innerShadow = inner
  return fx
}
