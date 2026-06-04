/**
 * 从 computedStyle 把一个元素「自身的盒子」画到一张 canvas 上 ——
 * 只画它自己（背景色 / 渐变 / 边框 / 圆角），不含任何子元素像素，
 * 这样分层时父盒子的 bg 层与子元素层不会互相重复。
 *
 * 画布尺寸 = 元素 rect × scale；内部用 ctx.scale 后按 CSS px 作图。
 */
import { createCanvas, type CanvasLike } from '../canvas/factory'
import type { LayoutNode } from './layout-types'

export interface RGBA {
  r: number
  g: number
  b: number
  a: number
}

/** 解析 CSS 颜色（rgb/rgba/#hex/transparent）。解析不了返回全透明黑。 */
export function parseCssColor(input: string): RGBA {
  const s = (input || '').trim().toLowerCase()
  if (!s || s === 'transparent' || s === 'none') return { r: 0, g: 0, b: 0, a: 0 }

  const rgb = s.match(
    /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/
  )
  if (rgb) {
    const a = rgb[4] == null ? 1 : rgb[4].endsWith('%') ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4])
    return {
      r: Math.round(Number(rgb[1])),
      g: Math.round(Number(rgb[2])),
      b: Math.round(Number(rgb[3])),
      a,
    }
  }

  const hex = s.match(/^#([0-9a-f]{3,8})$/)
  if (hex) {
    const h = hex[1]
    if (h.length === 3 || h.length === 4) {
      const r = parseInt(h[0] + h[0], 16)
      const g = parseInt(h[1] + h[1], 16)
      const b = parseInt(h[2] + h[2], 16)
      const a = h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1
      return { r, g, b, a }
    }
    if (h.length === 6 || h.length === 8) {
      const r = parseInt(h.slice(0, 2), 16)
      const g = parseInt(h.slice(2, 4), 16)
      const b = parseInt(h.slice(4, 6), 16)
      const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1
      return { r, g, b, a }
    }
  }

  return { r: 0, g: 0, b: 0, a: 0 }
}

function rgbaStr(c: RGBA): string {
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a})`
}

/** 取一个角的圆角半径（CSS 可能是 "8px" 或 "8px 4px"，近似取第一个像素值） */
function radiusPx(value: string): number {
  const m = (value || '').match(/([\d.]+)px/)
  return m ? Math.max(0, parseFloat(m[1])) : 0
}

function widthPx(value: string): number {
  const m = (value || '').match(/([\d.]+)px/)
  return m ? Math.max(0, parseFloat(m[1])) : 0
}

/** 描一个圆角矩形路径（半径自动夹到不超过半宽/半高） */
function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  tl: number,
  tr: number,
  br: number,
  bl: number
): void {
  const max = Math.min(w, h) / 2
  tl = Math.min(tl, max)
  tr = Math.min(tr, max)
  br = Math.min(br, max)
  bl = Math.min(bl, max)
  ctx.beginPath()
  ctx.moveTo(x + tl, y)
  ctx.lineTo(x + w - tr, y)
  ctx.arcTo(x + w, y, x + w, y + tr, tr)
  ctx.lineTo(x + w, y + h - br)
  ctx.arcTo(x + w, y + h, x + w - br, y + h, br)
  ctx.lineTo(x + bl, y + h)
  ctx.arcTo(x, y + h, x, y + h - bl, bl)
  ctx.lineTo(x, y + tl)
  ctx.arcTo(x, y, x + tl, y, tl)
  ctx.closePath()
}

/** 解析 linear-gradient，画不了返回 null（交回纯色处理） */
function tryLinearGradient(
  ctx: CanvasRenderingContext2D,
  cssValue: string,
  w: number,
  h: number
): CanvasGradient | null {
  const m = cssValue.match(/linear-gradient\(([\s\S]*)\)/i)
  if (!m) return null
  const inner = m[1]
  // 拆分顶层逗号（避免拆到 rgba(...) 里的逗号）
  const parts = splitTopLevel(inner)
  if (parts.length === 0) return null

  let angle = 180 // 默认从上到下
  let stopParts = parts
  const first = parts[0].trim()
  if (/deg$/.test(first)) {
    angle = parseFloat(first)
    stopParts = parts.slice(1)
  } else if (/^to\s/i.test(first)) {
    angle = directionToAngle(first)
    stopParts = parts.slice(1)
  }
  if (stopParts.length < 2) return null

  // 角度 → 渐变线两端点（CSS：0deg 朝上，顺时针）
  const rad = ((angle - 90) * Math.PI) / 180
  const cx = w / 2
  const cy = h / 2
  const len = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad))
  const dx = (Math.cos(rad) * len) / 2
  const dy = (Math.sin(rad) * len) / 2
  const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy)
  return addStops(grad, stopParts)
}

/** 逐个加色标，跳过 napi canvas 不认的脏色；有效色标 < 2 时返回 null。 */
function addStops(grad: CanvasGradient, stopParts: string[]): CanvasGradient | null {
  const n = stopParts.length
  let ok = 0
  stopParts.forEach((sp, i) => {
    const { color, offset } = parseStop(sp.trim(), i, n)
    try {
      grad.addColorStop(offset, color)
      ok++
    } catch {
      /* skip bad stop */
    }
  })
  return ok >= 2 ? grad : null
}

/**
 * 解析 radial-gradient，画不了返回 null。形状/尺寸/位置做近似：渐变圆心取盒子
 * 中心（或 `at x y` 指定的位置），半径用「到最远角」的距离（farthest-corner）。
 */
function tryRadialGradient(
  ctx: CanvasRenderingContext2D,
  cssValue: string,
  w: number,
  h: number
): CanvasGradient | null {
  const m = cssValue.match(/radial-gradient\(([\s\S]*)\)/i)
  if (!m) return null
  const parts = splitTopLevel(m[1])
  if (parts.length === 0) return null

  // 圆心默认盒子中心；若首段含 "at x y" 则解析出来
  let cx = w / 2
  let cy = h / 2
  let stopParts = parts
  const first = parts[0].trim()
  if (!looksLikeColorStop(first)) {
    const at = first.match(/at\s+(.+)$/i)
    if (at) {
      const pos = parsePosition(at[1], w, h)
      cx = pos.x
      cy = pos.y
    }
    stopParts = parts.slice(1)
  }
  if (stopParts.length < 2) return null

  // farthest-corner 半径
  const r = Math.max(
    Math.hypot(cx, cy),
    Math.hypot(w - cx, cy),
    Math.hypot(cx, h - cy),
    Math.hypot(w - cx, h - cy)
  )
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r || 1)
  return addStops(grad, stopParts)
}

/** 某个 gradient 分段看起来是不是「颜色色标」（而非形状/位置配置） */
function looksLikeColorStop(seg: string): boolean {
  return /rgba?\(|#[0-9a-f]{3,8}|\b(transparent|currentcolor)\b|^[a-z]+\s*\d*%?$/i.test(
    seg.trim()
  ) && !/\b(circle|ellipse|at|closest|farthest)\b/i.test(seg)
}

/** 解析 "50% 50%" / "left top" / "20px 30px" → 像素坐标 */
function parsePosition(value: string, w: number, h: number): { x: number; y: number } {
  const tokens = value.trim().split(/\s+/)
  const ax = tokens[0] ?? 'center'
  const ay = tokens[1] ?? 'center'
  return { x: axisToPx(ax, w), y: axisToPx(ay, h) }
}

function axisToPx(token: string, size: number): number {
  const t = token.toLowerCase()
  if (t === 'center') return size / 2
  if (t === 'left' || t === 'top') return 0
  if (t === 'right' || t === 'bottom') return size
  if (t.endsWith('%')) return (parseFloat(t) / 100) * size
  const px = parseFloat(t)
  return Number.isFinite(px) ? px : size / 2
}

function parseStop(
  sp: string,
  index: number,
  total: number
): { color: string; offset: number } {
  const pct = sp.match(/([\d.]+)%\s*$/)
  let offset = pct ? parseFloat(pct[1]) / 100 : index / Math.max(1, total - 1)
  offset = Math.min(1, Math.max(0, offset))
  const color = pct ? sp.slice(0, sp.lastIndexOf(pct[0])).trim() : sp
  return { color, offset }
}

function directionToAngle(dir: string): number {
  const d = dir.toLowerCase().replace(/^to\s+/, '').trim()
  const map: Record<string, number> = {
    top: 0,
    'top right': 45,
    right: 90,
    'bottom right': 135,
    bottom: 180,
    'bottom left': 225,
    left: 270,
    'top left': 315,
    'right top': 45,
    'right bottom': 135,
    'left bottom': 225,
    'left top': 315,
  }
  return map[d] ?? 180
}

/** 按顶层逗号拆分（括号内的逗号不拆） */
function splitTopLevel(s: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of s) {
    if (ch === '(') depth++
    else if (ch === ')') depth--
    if (ch === ',' && depth === 0) {
      out.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  if (cur.trim()) out.push(cur)
  return out
}

export interface PaintResult {
  canvas: CanvasLike
  /** true 表示确实画了东西（非全透明），false 表示该盒子无可见自绘 */
  painted: boolean
}

/**
 * 把元素自身的盒子画到画布。返回画布 + 是否画了东西。
 * 调用方负责把它放到 PSD 里 rect 对应的位置。
 */
export function paintBox(node: LayoutNode, scale: number): PaintResult {
  const w = Math.max(1, Math.round(node.rect.width * scale))
  const h = Math.max(1, Math.round(node.rect.height * scale))
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D
  ctx.scale(scale, scale)

  const cw = node.rect.width
  const ch = node.rect.height
  const st = node.style

  const tl = radiusPx(st.borderTopLeftRadius)
  const tr = radiusPx(st.borderTopRightRadius)
  const br = radiusPx(st.borderBottomRightRadius)
  const bl = radiusPx(st.borderBottomLeftRadius)

  let painted = false

  // ---- 背景填充：渐变优先，其次纯色 ----
  const bgImage = st.backgroundImage
  let filled = false
  if (bgImage && /\bgradient\b/i.test(bgImage)) {
    // 渐变解析/着色对脏色标很敏感（napi canvas 会抛 "Unsupported color
    // format"）。整块包 try：失败就退回纯色，绝不让单个盒子拖垮整次转换。
    try {
      let grad: CanvasGradient | null = null
      if (/radial-gradient/i.test(bgImage)) grad = tryRadialGradient(ctx, bgImage, cw, ch)
      else if (/linear-gradient/i.test(bgImage)) grad = tryLinearGradient(ctx, bgImage, cw, ch)
      if (grad) {
        roundRectPath(ctx, 0, 0, cw, ch, tl, tr, br, bl)
        ctx.fillStyle = grad as unknown as string
        ctx.fill()
        filled = true
        painted = true
      }
    } catch {
      filled = false
    }
  }
  if (!filled) {
    const bg = parseCssColor(st.backgroundColor)
    if (bg.a > 0) {
      roundRectPath(ctx, 0, 0, cw, ch, tl, tr, br, bl)
      ctx.fillStyle = rgbaStr(bg)
      ctx.fill()
      painted = true
    }
  }

  // ---- 边框 ----
  const bw = {
    t: widthPx(st.borderTopWidth),
    r: widthPx(st.borderRightWidth),
    b: widthPx(st.borderBottomWidth),
    l: widthPx(st.borderLeftWidth),
  }
  const bc = {
    t: parseCssColor(st.borderTopColor),
    r: parseCssColor(st.borderRightColor),
    b: parseCssColor(st.borderBottomColor),
    l: parseCssColor(st.borderLeftColor),
  }
  const styles = [st.borderTopStyle, st.borderRightStyle, st.borderBottomStyle, st.borderLeftStyle]
  const anyBorder =
    (bw.t > 0 && bc.t.a > 0) ||
    (bw.r > 0 && bc.r.a > 0) ||
    (bw.b > 0 && bc.b.a > 0) ||
    (bw.l > 0 && bc.l.a > 0)

  const uniform =
    bw.t === bw.r && bw.r === bw.b && bw.b === bw.l &&
    sameColor(bc.t, bc.r) && sameColor(bc.r, bc.b) && sameColor(bc.b, bc.l) &&
    styles.every((s) => s !== 'none' && s !== 'hidden')

  if (anyBorder && uniform && bw.t > 0) {
    // 四边一致：沿圆角路径描边（描边居中，inset 半个线宽以贴合 border-box）
    const inset = bw.t / 2
    roundRectPath(
      ctx,
      inset,
      inset,
      cw - bw.t,
      ch - bw.t,
      Math.max(0, tl - inset),
      Math.max(0, tr - inset),
      Math.max(0, br - inset),
      Math.max(0, bl - inset)
    )
    ctx.lineWidth = bw.t
    ctx.strokeStyle = rgbaStr(bc.t)
    ctx.stroke()
    painted = true
  } else if (anyBorder) {
    // 四边不一致：忽略圆角，逐边画直条带（MVP 近似）
    if (bw.t > 0 && bc.t.a > 0) fillRect(ctx, 0, 0, cw, bw.t, bc.t)
    if (bw.b > 0 && bc.b.a > 0) fillRect(ctx, 0, ch - bw.b, cw, bw.b, bc.b)
    if (bw.l > 0 && bc.l.a > 0) fillRect(ctx, 0, 0, bw.l, ch, bc.l)
    if (bw.r > 0 && bc.r.a > 0) fillRect(ctx, cw - bw.r, 0, bw.r, ch, bc.r)
    painted = true
  }

  return { canvas, painted }
}

function sameColor(a: RGBA, b: RGBA): boolean {
  return a.r === b.r && a.g === b.g && a.b === b.b && a.a === b.a
}

function fillRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  c: RGBA
): void {
  ctx.fillStyle = rgbaStr(c)
  ctx.fillRect(x, y, w, h)
}

/** 该元素的样式是否产生「自身可见绘制」（背景 / 边框）。用于分层判定是否需要 bg 层。 */
export function hasOwnPaint(node: LayoutNode): boolean {
  const st = node.style
  if (parseCssColor(st.backgroundColor).a > 0) return true
  if (st.backgroundImage && st.backgroundImage !== 'none') return true
  const borders: Array<[string, string, string]> = [
    [st.borderTopWidth, st.borderTopStyle, st.borderTopColor],
    [st.borderRightWidth, st.borderRightStyle, st.borderRightColor],
    [st.borderBottomWidth, st.borderBottomStyle, st.borderBottomColor],
    [st.borderLeftWidth, st.borderLeftStyle, st.borderLeftColor],
  ]
  for (const [w, style, color] of borders) {
    if (widthPx(w) > 0 && style !== 'none' && style !== 'hidden' && parseCssColor(color).a > 0) {
      return true
    }
  }
  return false
}
