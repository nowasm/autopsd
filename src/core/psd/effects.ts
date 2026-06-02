/**
 * 图层样式（Layer Effects）的预览渲染。
 *
 * PSD 把「图层像素」和「图层样式」分开存：`layer.canvas` 只有裸像素，
 * 投影 / 描边 / 内阴影等存在 `layer.effects` 里、由 Photoshop 合成时实时算出。
 * 本模块在浏览器 canvas 上近似重算这些效果，让预览能呈现它们。
 *
 * 已支持：投影、外发光、颜色叠加、内阴影、描边。
 * 未支持（成本高、收益低）：斜面浮雕、光泽、渐变 / 图案叠加、内发光。
 */
import type { LayerEffectsInfo } from 'ag-psd'
import { createCanvas } from '../canvas/factory'

type Cv = HTMLCanvasElement

/** PSD 混合模式 → canvas globalCompositeOperation */
const BLEND: Record<string, GlobalCompositeOperation> = {
  normal: 'source-over',
  'pass through': 'source-over',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  darken: 'darken',
  lighten: 'lighten',
  'color dodge': 'color-dodge',
  'linear dodge': 'lighter',
  'color burn': 'color-burn',
  'hard light': 'hard-light',
  'soft light': 'soft-light',
  difference: 'difference',
  exclusion: 'exclusion',
  hue: 'hue',
  saturation: 'saturation',
  color: 'color',
  luminosity: 'luminosity',
}

function newCanvas(w: number, h: number): Cv {
  return createCanvas(w, h)
}

function ctxOf(c: Cv): CanvasRenderingContext2D {
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('canvas 2d context unavailable')
  return ctx
}

/** 取像素值：数字直接用，UnitsValue 取 .value */
function px(v: unknown): number {
  if (typeof v === 'number') return v
  if (v && typeof v === 'object' && 'value' in v) {
    return Number((v as { value: number }).value) || 0
  }
  return 0
}

/** ag-psd Color → css rgba 字符串 */
function colorToCss(color: unknown, alpha = 1): string {
  const c = color as { r?: number; g?: number; b?: number } | undefined
  const r = Math.round(c?.r ?? 0)
  const g = Math.round(c?.g ?? 0)
  const b = Math.round(c?.b ?? 0)
  return `rgba(${r},${g},${b},${alpha})`
}

/** 效果不透明度归一到 0-1（兼容 0-1 与 0-100 两种写法） */
function normOpacity(o: unknown): number {
  let v: number | null = null
  if (typeof o === 'number') v = o
  else if (o && typeof o === 'object' && 'value' in o) {
    v = Number((o as { value: number }).value)
  }
  if (v == null || !Number.isFinite(v)) return 1
  return v > 1 ? v / 100 : v
}

function blendOf(mode: unknown, fallback: GlobalCompositeOperation): GlobalCompositeOperation {
  if (typeof mode === 'string') return BLEND[mode] ?? fallback
  return fallback
}

/** 把源图的 alpha 轮廓整体填成纯色 */
function tint(src: Cv, css: string, w: number, h: number): Cv {
  const out = newCanvas(w, h)
  const ctx = ctxOf(out)
  ctx.drawImage(src, 0, 0)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = css
  ctx.fillRect(0, 0, w, h)
  return out
}

/** alpha 取反：alpha' = 1 - alpha */
function complement(src: Cv, w: number, h: number): Cv {
  const out = newCanvas(w, h)
  const ctx = ctxOf(out)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.globalCompositeOperation = 'destination-out'
  ctx.drawImage(src, 0, 0)
  return out
}

/** 形态学膨胀近似：把 mask 沿圆周多个方向偏移叠加 */
function dilate(src: Cv, radius: number, w: number, h: number): Cv {
  const out = newCanvas(w, h)
  const ctx = ctxOf(out)
  if (radius <= 0) {
    ctx.drawImage(src, 0, 0)
    return out
  }
  const steps = 24
  for (const rr of [radius, radius * 0.66, radius * 0.33]) {
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2
      ctx.drawImage(src, rr * Math.cos(a), rr * Math.sin(a))
    }
  }
  ctx.drawImage(src, 0, 0)
  return out
}

/** 形态学腐蚀 = 取反 → 膨胀 → 再取反 */
function erode(src: Cv, radius: number, w: number, h: number): Cv {
  if (radius <= 0) {
    const out = newCanvas(w, h)
    ctxOf(out).drawImage(src, 0, 0)
    return out
  }
  return complement(dilate(complement(src, w, h), radius, w, h), w, h)
}

/** PS 光照角度 → 阴影在屏幕坐标系下的偏移（阴影背对光源） */
function shadowOffset(angle: number, distance: number): { dx: number; dy: number } {
  const rad = (angle * Math.PI) / 180
  return { dx: -distance * Math.cos(rad), dy: distance * Math.sin(rad) }
}

function enabled(e: { enabled?: boolean }): boolean {
  return e.enabled !== false
}

/** 该图层是否有需要渲染的样式 */
export function hasRenderableEffects(effects: LayerEffectsInfo | undefined): boolean {
  if (!effects) return false
  const someEnabled = (arr: unknown): boolean =>
    Array.isArray(arr) && arr.some((e) => enabled(e as { enabled?: boolean }))
  return (
    someEnabled(effects.dropShadow) ||
    someEnabled(effects.innerShadow) ||
    someEnabled(effects.solidFill) ||
    someEnabled(effects.stroke) ||
    (!!effects.outerGlow && enabled(effects.outerGlow))
  )
}

/**
 * 估算图层样式会向外溢出的像素边距（投影 / 外发光 / 外描边会超出裸像素轮廓）。
 * 烘焙样式到像素时，用它把画布向四周扩出这么多，避免阴影 / 发光被裁掉。
 */
export function effectsPadding(effects: LayerEffectsInfo | undefined): number {
  if (!effects) return 0
  let pad = 0
  const grow = (size: unknown, distance: unknown = 0) => {
    pad = Math.max(pad, px(size) + px(distance))
  }
  for (const ds of effects.dropShadow ?? []) if (enabled(ds)) grow(ds.size, ds.distance)
  const og = effects.outerGlow as { enabled?: boolean; size?: unknown } | undefined
  if (og && enabled(og)) grow(og.size)
  for (const st of effects.stroke ?? []) {
    if (!enabled(st)) continue
    // 仅外描边 / 居中描边会向外溢出
    const pos = (st.position as string) ?? 'outside'
    if (pos === 'inside') continue
    grow(st.size)
  }
  // 额外留一点余量给模糊的羽化边缘
  return Math.ceil(pad) + 4
}

/**
 * 给「内容画布」叠加图层样式，返回带样式的新画布。
 * `content` 是一张文档尺寸、只含图层裸像素的画布。
 * 叠加顺序遵循 Photoshop：投影 → 外发光 → 内容 → 颜色叠加 → 内阴影 → 描边。
 */
export function applyLayerEffects(
  content: Cv,
  effects: LayerEffectsInfo,
  w: number,
  h: number
): Cv {
  const out = newCanvas(w, h)
  const ctx = ctxOf(out)

  // 1. 投影（内容下方）
  for (const ds of effects.dropShadow ?? []) {
    if (!enabled(ds)) continue
    const size = px(ds.size)
    const { dx, dy } = shadowOffset(ds.angle ?? 120, px(ds.distance))
    const sil = tint(content, colorToCss(ds.color), w, h)
    ctx.save()
    ctx.globalAlpha = normOpacity(ds.opacity)
    ctx.globalCompositeOperation = blendOf(ds.blendMode, 'source-over')
    if (size > 0) ctx.filter = `blur(${size}px)`
    ctx.drawImage(sil, dx, dy)
    ctx.restore()
  }

  // 2. 外发光（内容下方）
  const og = effects.outerGlow
  if (og && enabled(og)) {
    const glow = og as Record<string, unknown>
    const size = px(glow.size)
    const sil = tint(content, colorToCss(glow.color), w, h)
    ctx.save()
    ctx.globalAlpha = normOpacity(glow.opacity)
    ctx.globalCompositeOperation = blendOf(glow.blendMode, 'lighter')
    if (size > 0) ctx.filter = `blur(${size}px)`
    ctx.drawImage(sil, 0, 0)
    ctx.restore()
  }

  // 3. 图层内容本身
  ctx.save()
  ctx.drawImage(content, 0, 0)
  ctx.restore()

  // 4. 颜色叠加（裁剪在内容 alpha 内）
  for (const sf of effects.solidFill ?? []) {
    if (!enabled(sf)) continue
    const fill = tint(content, colorToCss(sf.color), w, h)
    ctx.save()
    ctx.globalAlpha = normOpacity(sf.opacity)
    ctx.globalCompositeOperation = blendOf(sf.blendMode, 'source-over')
    ctx.drawImage(fill, 0, 0)
    ctx.restore()
  }

  // 5. 内阴影：内容取反 → 上色 → 模糊偏移 → 裁剪回内容内部
  for (const is of effects.innerShadow ?? []) {
    if (!enabled(is)) continue
    const size = px(is.size)
    const { dx, dy } = shadowOffset(is.angle ?? 120, px(is.distance))
    const comp = tint(complement(content, w, h), colorToCss(is.color), w, h)
    const shadow = newCanvas(w, h)
    const sctx = ctxOf(shadow)
    if (size > 0) sctx.filter = `blur(${size}px)`
    sctx.drawImage(comp, dx, dy)
    sctx.filter = 'none'
    sctx.globalCompositeOperation = 'destination-in'
    sctx.drawImage(content, 0, 0)
    ctx.save()
    ctx.globalAlpha = normOpacity(is.opacity)
    ctx.globalCompositeOperation = blendOf(is.blendMode, 'multiply')
    ctx.drawImage(shadow, 0, 0)
    ctx.restore()
  }

  // 6. 描边（内容上方）：描边区域 = 膨胀轮廓 − 腐蚀轮廓
  for (const st of effects.stroke ?? []) {
    if (!enabled(st)) continue
    const size = px(st.size)
    if (size <= 0) continue
    const pos = (st.position as string) ?? 'outside'
    const dOut = pos === 'outside' ? size : pos === 'center' ? size / 2 : 0
    const dIn = pos === 'inside' ? size : pos === 'center' ? size / 2 : 0
    const outer = dilate(content, dOut, w, h)
    const inner = erode(content, dIn, w, h)
    const region = newCanvas(w, h)
    const rctx = ctxOf(region)
    rctx.drawImage(outer, 0, 0)
    rctx.globalCompositeOperation = 'destination-out'
    rctx.drawImage(inner, 0, 0)
    const colored = tint(region, colorToCss(st.color), w, h)
    ctx.save()
    ctx.globalAlpha = normOpacity(st.opacity)
    ctx.globalCompositeOperation = blendOf(st.blendMode, 'source-over')
    ctx.drawImage(colored, 0, 0)
    ctx.restore()
  }

  return out
}
