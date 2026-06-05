/**
 * 用 Playwright（无头 chromium）渲染 HTML/URL，对每个元素做「隔离截图」取其
 * 自身像素，产出一棵带 PNG 的 CapturedTree。
 *
 * 隔离截图：截图前把整页元素 visibility:hidden，只让目标元素可见、且它的子元素
 * 仍隐藏 —— 于是截到的就是「该元素自身绘制」（背景/边框/渐变/阴影/文字/图片），
 * 不含子元素（子元素各自成层）。再配合 omitBackground 得到透明底。
 * 渐变、阴影、真实字体、抗锯齿、混合模式等全是浏览器原样输出 → 高保真。
 *
 * --editable-text 模式：文字元素的截图把文字临时设为透明，只截背景；文字另由
 * writer 产出可编辑文字层。
 *
 * playwright 懒加载：只有跑 html2psd 才 import。
 */
import { existsSync } from 'node:fs'
import { resolve, dirname, basename } from 'node:path'
import type { CapturedNode, CapturedTree } from './layout-types'
import { startStaticServer, type StaticServer } from './serve'
import { createCanvas, loadImage } from '../canvas/factory'

export interface CaptureOptions {
  viewportWidth: number
  viewportHeight: number
  /** 导出缩放（= deviceScaleFactor），截图像素已是 scale× */
  scale: number
  /** true 只捕获首屏，否则整页 scrollHeight */
  viewportOnly: boolean
  /** 文字输出为可编辑文字层（背景另截不含文字的像素层） */
  editableText: boolean
  /** 等待：纯数字 = 额外等待毫秒；否则当 CSS selector 等待出现 */
  wait?: string
  onProgress?: (msg: string) => void
}

/**
 * 解析输入为导航地址。本地 .html 以其目录起临时静态服务器用 http:// 打开，
 * 否则 file:// 下浏览器会因 CORS 拦掉 JSX/JS/图片的 XHR，运行时渲染的稿子出不来。
 */
async function resolveTarget(
  input: string,
  onProgress?: (m: string) => void
): Promise<{ url: string; server: StaticServer | null }> {
  if (/^https?:\/\//i.test(input) || /^file:\/\//i.test(input)) {
    return { url: input, server: null }
  }
  const abs = resolve(input)
  if (!existsSync(abs)) {
    throw new Error(`HTML 输入不存在：${abs}（也不是 http(s)/file URL）`)
  }
  const server = await startStaticServer(dirname(abs))
  const url = `${server.origin}/${encodeURIComponent(basename(abs))}`
  onProgress?.(`serving ${dirname(abs)} at ${server.origin}`)
  return { url, server }
}

/** 隔离用样式表：默认全隐，标记元素可见、子元素仍隐、自身 opacity 归一；notext 时文字透明。 */
const ISOLATION_CSS = `
  html.__h2p_iso, html.__h2p_iso body { background: transparent !important; }
  html.__h2p_iso *, html.__h2p_iso *::before, html.__h2p_iso *::after { visibility: hidden !important; }
  html.__h2p_iso [data-h2p-on] { visibility: visible !important; opacity: 1 !important; }
  html.__h2p_iso [data-h2p-on]::before, html.__h2p_iso [data-h2p-on]::after { visibility: visible !important; }
  html.__h2p_iso [data-h2p-on] * , html.__h2p_iso [data-h2p-on] *::before, html.__h2p_iso [data-h2p-on] *::after { visibility: hidden !important; }
  html.__h2p_iso [data-h2p-notext] { color: transparent !important; text-shadow: none !important; }
  html.__h2p_iso [data-h2p-measure] { background: transparent !important; border-color: transparent !important; box-shadow: none !important; outline: none !important; }
`

/** 去掉字体名尾部的字重/样式词（如 "Noto Sans SC Thin" → "Noto Sans SC"），
 *  因为 CDP 对可变字体会报带实例名的家族名，需还原到基础家族再按字重解析。 */
function normalizeFamily(name: string): string {
  return name
    .replace(
      /\s+(Thin|ExtraLight|UltraLight|DemiLight|SemiLight|Light|Medium|SemiBold|DemiBold|ExtraBold|UltraBold|Bold|Black|Heavy|Regular|Normal|Italic|Oblique)$/i,
      ''
    )
    .trim()
}

/**
 * 用 CDP CSS.getPlatformFontsForNode 查询每段文字浏览器实际渲染所用的字体，把它
 * （规范化后）放到该节点 fontFamilies 回退链最前。这样 editable 模式下文字层选的
 * 字体与浏览器一致 —— 尤其能修「monospace 栈里的中文回退到 NSimSun/宋体」这类情况。
 */
async function applyPlatformFonts(
  page: import('playwright').Page,
  root: CapturedNode,
  onProgress?: (m: string) => void
): Promise<void> {
  const textNodes: CapturedNode[] = []
  const collect = (n: CapturedNode): void => {
    if (n.text) textNodes.push(n)
    n.children.forEach(collect)
  }
  collect(root)
  if (textNodes.length === 0) return

  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const { root: doc } = (await cdp.send('DOM.getDocument', { depth: -1 })) as {
    root: { nodeId: number }
  }
  onProgress?.(`querying actual fonts for ${textNodes.length} text node(s)…`)

  for (const node of textNodes) {
    try {
      const { nodeId } = (await cdp.send('DOM.querySelector', {
        nodeId: doc.nodeId,
        selector: `[data-h2p-id="${node.id}"]`,
      })) as { nodeId: number }
      if (!nodeId) continue
      const { fonts } = (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })) as {
        fonts: Array<{ familyName: string; glyphCount: number }>
      }
      const actual = fonts
        .filter((f) => f.glyphCount > 0 && f.familyName)
        .sort((a, b) => b.glyphCount - a.glyphCount)
        .map((f) => normalizeFamily(f.familyName))
      if (actual.length && node.text) {
        const seen = new Set<string>()
        node.text.fontFamilies = [...actual, ...node.text.fontFamilies].filter((f) => {
          const k = f.toLowerCase()
          if (seen.has(k)) return false
          seen.add(k)
          return true
        })
      }
    } catch {
      /* 单个节点查询失败则跳过 */
    }
  }
  await cdp.detach().catch(() => {})
}

/**
 * 逐段文字单独隔离截图（只显示文字、背景/边框/子元素全隐），从像素扫出墨迹最顶端
 * 一行，得到真实基线 = 墨迹顶(文档 px) + inkAscent。覆盖 node.text.baselinePx。
 * 必须在注入隔离样式、加上 __h2p_iso 类之后调用。
 */
async function measureBaselines(
  page: import('playwright').Page,
  root: CapturedNode,
  W: number,
  H: number,
  scale: number,
  onProgress?: (m: string) => void
): Promise<void> {
  const textNodes: CapturedNode[] = []
  const collect = (n: CapturedNode): void => {
    if (n.text) textNodes.push(n)
    n.children.forEach(collect)
  }
  collect(root)
  if (textNodes.length === 0) return
  onProgress?.(`measuring baselines for ${textNodes.length} text node(s)…`)

  for (const node of textNodes) {
    const r = node.rect
    const x = Math.max(0, Math.floor(r.x))
    const y = Math.max(0, Math.floor(r.y))
    const w = Math.min(W - x, Math.ceil(r.x + r.width) - x)
    const h = Math.min(H - y, Math.ceil(r.y + r.height) - y)
    if (w <= 0 || h <= 0 || !node.text) continue
    try {
      await page.evaluate((id) => {
        const el = document.querySelector(`[data-h2p-id="${id}"]`)
        if (el) {
          el.setAttribute('data-h2p-on', '1')
          el.setAttribute('data-h2p-measure', '1')
        }
      }, node.id)
      const buf = await page.screenshot({
        clip: { x, y, width: w, height: h },
        omitBackground: true,
        type: 'png',
      })
      await page.evaluate((id) => {
        const el = document.querySelector(`[data-h2p-id="${id}"]`)
        if (el) {
          el.removeAttribute('data-h2p-on')
          el.removeAttribute('data-h2p-measure')
        }
      }, node.id)

      const inkTopRow = await topInkRow(buf)
      if (inkTopRow >= 0) {
        const inkTopCss = y + inkTopRow / scale
        node.text.baselinePx = inkTopCss + node.text.inkAscentPx
      }
    } catch {
      /* 测不到则保留按度量算出的 baselinePx */
    }
  }
}

/** 解码 PNG，返回第一行含非透明像素的行号（截图像素坐标）；全透明返回 -1。 */
async function topInkRow(png: Uint8Array): Promise<number> {
  let img
  try {
    img = await loadImage(png)
  } catch {
    return -1
  }
  const w = (img as { width?: number }).width ?? 0
  const h = (img as { height?: number }).height ?? 0
  if (w <= 0 || h <= 0) return -1
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D
  ctx.drawImage(img as unknown as CanvasImageSource, 0, 0)
  const data = ctx.getImageData(0, 0, w, h).data
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      if (data[(row * w + col) * 4 + 3] > 16) return row
    }
  }
  return -1
}

export async function captureLayout(
  input: string,
  opts: CaptureOptions
): Promise<CapturedTree> {
  const { url, server } = await resolveTarget(input, opts.onProgress)

  let browser: Awaited<ReturnType<typeof import('playwright').chromium.launch>> | null = null
  try {
    opts.onProgress?.('launching chromium…')

    let chromium: typeof import('playwright').chromium
    try {
      ;({ chromium } = await import('playwright'))
    } catch {
      throw new Error(
        'html2psd 需要 playwright。请先安装：npm i playwright 并执行 `npx playwright install chromium`'
      )
    }

    try {
      browser = await chromium.launch()
    } catch (err) {
      throw new Error(
        `chromium 启动失败，请确认已执行 \`npx playwright install chromium\`。原始错误：${
          err instanceof Error ? err.message : String(err)
        }`
      )
    }

    const page = await browser.newPage({
      viewport: { width: opts.viewportWidth, height: opts.viewportHeight },
      // 导出缩放交给 deviceScaleFactor —— 截图直接出 scale× 像素，最锐利。
      deviceScaleFactor: opts.scale,
    })
    opts.onProgress?.(`navigating: ${url}`)
    await page.goto(url, { waitUntil: 'networkidle' })

    if (opts.wait) {
      if (/^\d+$/.test(opts.wait)) {
        await page.waitForTimeout(Number(opts.wait))
      } else {
        opts.onProgress?.(`waiting for selector: ${opts.wait}`)
        await page.waitForSelector(opts.wait, { timeout: 30000 })
      }
    }

    // settle：等字体就绪 + 图片加载完，避免截到半成品
    await page.evaluate(() => (document as Document).fonts?.ready).catch(() => {})
    await page
      .waitForFunction(() => Array.from(document.images).every((i) => i.complete), { timeout: 15000 })
      .catch(() => {})
    await page.waitForTimeout(300)

    // 整页时把视口高度撑到内容高度，保证 clip 截图能覆盖到首屏以下的内容
    if (!opts.viewportOnly) {
      const fullH = await page.evaluate(() =>
        Math.max(document.documentElement.scrollHeight, window.innerHeight)
      )
      if (fullH > opts.viewportHeight) {
        await page.setViewportSize({ width: opts.viewportWidth, height: fullH })
        await page.waitForTimeout(150)
      }
    }

    opts.onProgress?.('walking DOM…')
    const tree = (await page.evaluate(walkDom, {
      viewportOnly: opts.viewportOnly,
    })) as { cssWidth: number; cssHeight: number; root: CapturedNode }

    // 决定每个节点是否需要截图（以及是否要隐藏文字只截背景）
    const shootNodes: CapturedNode[] = []
    const collect = (n: CapturedNode): void => {
      const need = opts.editableText ? n.boxPaint : n.paint
      if (need) shootNodes.push(n)
      n.children.forEach(collect)
    }
    collect(tree.root)

    // editable 模式：趁页面正常渲染时，用 CDP 问浏览器每段文字「实际」用了什么字体
    //（如 monospace 栈的中文实际落到 NSimSun 而非雅黑），把它放到字体回退链最前。
    if (opts.editableText) {
      try {
        await applyPlatformFonts(page, tree.root, opts.onProgress)
      } catch {
        /* CDP 不可用则跳过，保持原有字体回退逻辑 */
      }
    }

    opts.onProgress?.(`isolating ${shootNodes.length} layer(s)…`)
    await page.addStyleTag({ content: ISOLATION_CSS })
    await page.evaluate(() => document.documentElement.classList.add('__h2p_iso'))

    const W = tree.cssWidth
    const H = tree.cssHeight

    // editable 模式：逐段文字单独截图（只留文字、隐藏背景/子元素），从像素测出墨迹
    // 最顶端，baseline = 墨迹顶 + inkAscent。这比按字体度量「算」基线更准，能钉住
    // flex 居中等场景。
    if (opts.editableText) {
      await measureBaselines(page, tree.root, W, H, opts.scale, opts.onProgress)
    }
    for (const node of shootNodes) {
      const r = node.rect
      const x = Math.max(0, Math.floor(r.x))
      const y = Math.max(0, Math.floor(r.y))
      const w = Math.min(W - x, Math.ceil(r.x + r.width) - x)
      const h = Math.min(H - y, Math.ceil(r.y + r.height) - y)
      if (w <= 0 || h <= 0) continue
      const hideText = opts.editableText && !!node.text
      try {
        await page.evaluate(
          ({ id, hideText }) => {
            const el = document.querySelector(`[data-h2p-id="${id}"]`)
            if (el) {
              el.setAttribute('data-h2p-on', '1')
              if (hideText) el.setAttribute('data-h2p-notext', '1')
            }
          },
          { id: node.id, hideText }
        )
        const buf = await page.screenshot({
          clip: { x, y, width: w, height: h },
          omitBackground: true,
          type: 'png',
        })
        node.png = new Uint8Array(buf)
        node.rect = { x, y, width: w, height: h }
        await page.evaluate((id) => {
          const el = document.querySelector(`[data-h2p-id="${id}"]`)
          if (el) {
            el.removeAttribute('data-h2p-on')
            el.removeAttribute('data-h2p-notext')
          }
        }, node.id)
      } catch {
        node.png = undefined
      }
    }

    return {
      cssWidth: W,
      cssHeight: H,
      scale: opts.scale,
      editableText: opts.editableText,
      root: tree.root,
    }
  } finally {
    if (browser) await browser.close()
    if (server) await server.close()
  }
}

/**
 * 在浏览器上下文里执行：遍历 document.body 子树，给每个元素打 data-h2p-id，
 * 产出 CapturedNode 树（不含 png）。
 *
 * ⚠️ 被序列化后在页面里运行：只能用浏览器全局，入参/返回值必须可 JSON 序列化。
 */
function walkDom(args: { viewportOnly: boolean }): {
  cssWidth: number
  cssHeight: number
  root: CapturedNode
} {
  const docEl = document.documentElement
  const cssWidth = Math.ceil(window.innerWidth)
  const cssHeight = args.viewportOnly
    ? Math.ceil(window.innerHeight)
    : Math.max(Math.ceil(docEl.scrollHeight), Math.ceil(window.innerHeight))

  const scrollX = window.scrollX
  const scrollY = window.scrollY
  let counter = 0

  function directText(el: Element): string {
    let s = ''
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 3) s += n.textContent ?? ''
    }
    return s.replace(/\s+/g, ' ').trim()
  }

  function nameOf(el: Element, text: string): string {
    if (el.id) return `#${el.id}`
    const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean)[0]
    const tag = el.tagName.toLowerCase()
    if (cls) return `${tag}.${cls}`
    if (text) return text.length > 24 ? text.slice(0, 24) + '…' : text
    return tag
  }

  function pxNum(v: string, fallback: number): number {
    const m = (v || '').match(/(-?[\d.]+)px/)
    return m ? parseFloat(m[1]) : fallback
  }

  // 用 1px canvas 把任意 CSS 颜色（rgb/hsl/#hex/named/oklch/lab/color()…）规范化为
  // 精确 rgba。regex 只认 rgb()，会把 oklch 等新格式解析成黑色 —— 这是文字变黑的根因。
  const colorProbe = document.createElement('canvas')
  colorProbe.width = colorProbe.height = 1
  const colorCtx = colorProbe.getContext('2d', { willReadFrequently: true })
  function parseColor(v: string): { r: number; g: number; b: number; a: number } {
    if (!colorCtx) return { r: 0, g: 0, b: 0, a: 1 }
    colorCtx.clearRect(0, 0, 1, 1)
    colorCtx.fillStyle = '#000'
    try {
      colorCtx.fillStyle = v
    } catch {
      return { r: 0, g: 0, b: 0, a: 1 }
    }
    colorCtx.fillRect(0, 0, 1, 1)
    const d = colorCtx.getImageData(0, 0, 1, 1).data
    return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 }
  }

  /**
   * 文字实际渲染包围盒（文档坐标）+ 首行基线 + 是否单行。
   * 基线按 CSS 行内盒模型算：行盒顶 + 半行距 + ascent（ascent 用页面已渲染字体测量）。
   */
  function textGeom(
    el: Element,
    cs: CSSStyleDeclaration,
    text: string,
    fallback: { x: number; y: number; width: number; height: number }
  ): {
    rect: { x: number; y: number; width: number; height: number }
    baselinePx: number
    inkAscentPx: number
    singleLine: boolean
  } {
    try {
      // 只量该元素「自身文字节点」的包围盒，排除前导/中间的子元素（如文字前面的
      // 绿色方块图标）—— 否则 selectNodeContents(el) 会把图标算进去，文字左缘偏左、
      // 与图标贴在一起。逐个文字节点取 client rects 求并集。
      const textNodes = Array.from(el.childNodes).filter(
        (n) => n.nodeType === 3 && (n.textContent ?? '').trim().length > 0
      )
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity
      const tops = new Set<number>()
      const collectRects = (rects: DOMRectList): void => {
        for (const cr of Array.from(rects)) {
          if (cr.width <= 0 && cr.height <= 0) continue
          minX = Math.min(minX, cr.left)
          minY = Math.min(minY, cr.top)
          maxX = Math.max(maxX, cr.right)
          maxY = Math.max(maxY, cr.bottom)
          tops.add(Math.round(cr.top))
        }
      }
      if (textNodes.length > 0) {
        for (const tn of textNodes) {
          const rg = document.createRange()
          rg.selectNodeContents(tn)
          collectRects(rg.getClientRects())
        }
      } else {
        const range = document.createRange()
        range.selectNodeContents(el)
        collectRects(range.getClientRects())
      }
      const r = Number.isFinite(minX)
        ? { left: minX, top: minY, width: maxX - minX, height: maxY - minY }
        : { left: fallback.x, top: fallback.y, width: fallback.width, height: fallback.height }
      const lines = tops.size
      if (r.width > 0 && r.height > 0 && colorCtx) {
        colorCtx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
        const tm = colorCtx.measureText(text)
        const asc = tm.fontBoundingBoxAscent || pxNum(cs.fontSize, 16) * 0.8
        const desc = tm.fontBoundingBoxDescent || pxNum(cs.fontSize, 16) * 0.2
        const fs = pxNum(cs.fontSize, 16)
        const lh = cs.lineHeight === 'normal' ? asc + desc : pxNum(cs.lineHeight, fs * 1.2)
        const halfLead = (lh - (asc + desc)) / 2
        const baseline = r.top + halfLead + asc + scrollY
        // 实际墨迹 ascent（从基线到墨迹最顶）：用于「像素测墨迹顶 + ascent = 基线」
        const inkAscent = tm.actualBoundingBoxAscent || asc
        return {
          rect: { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height },
          baselinePx: baseline,
          inkAscentPx: inkAscent,
          singleLine: lines <= 1,
        }
      }
    } catch {
      /* fall through */
    }
    return {
      rect: fallback,
      baselinePx: fallback.y + fallback.height * 0.8,
      inkAscentPx: fallback.height * 0.8,
      singleLine: true,
    }
  }

  function applyTransform(text: string, tt: string): string {
    if (tt === 'uppercase') return text.toUpperCase()
    if (tt === 'lowercase') return text.toLowerCase()
    if (tt === 'capitalize') return text.replace(/\b\w/g, (c) => c.toUpperCase())
    return text
  }

  function textInfoOf(
    el: Element,
    cs: CSSStyleDeclaration,
    text: string,
    elemRect: { x: number; y: number; width: number; height: number }
  ): CapturedNode['text'] {
    const fontSizePx = pxNum(cs.fontSize, 16)
    const families = (cs.fontFamily || '')
      .split(',')
      .map((f) => f.replace(/['"]/g, '').trim())
      .filter(Boolean)
    const geom = textGeom(el, cs, text, elemRect)
    return {
      text: applyTransform(text, cs.textTransform),
      rect: geom.rect,
      baselinePx: geom.baselinePx,
      inkAscentPx: geom.inkAscentPx,
      singleLine: geom.singleLine,
      fontFamilies: families.length ? families : ['sans-serif'],
      fontSizePx,
      fontWeight: parseInt(cs.fontWeight, 10) || (cs.fontWeight === 'bold' ? 700 : 400),
      italic: cs.fontStyle === 'italic' || cs.fontStyle === 'oblique',
      color: parseColor(cs.color),
      lineHeightPx: pxNum(cs.lineHeight, fontSizePx * 1.2),
      letterSpacingPx: pxNum(cs.letterSpacing, 0),
      textAlign: cs.textAlign || 'left',
    }
  }

  function hasBoxPaint(el: Element, cs: CSSStyleDeclaration): boolean {
    if (el.tagName === 'IMG' && (el as HTMLImageElement).currentSrc) return true
    if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') return true
    if (cs.backgroundImage && cs.backgroundImage !== 'none') return true
    if (cs.boxShadow && cs.boxShadow !== 'none') return true
    for (const side of ['top', 'right', 'bottom', 'left']) {
      const w = parseFloat(cs.getPropertyValue(`border-${side}-width`))
      const style = cs.getPropertyValue(`border-${side}-style`)
      if (w > 0 && style !== 'none' && style !== 'hidden') return true
    }
    for (const pseudo of ['::before', '::after']) {
      const pcs = window.getComputedStyle(el, pseudo)
      if (pcs.content && pcs.content !== 'none' && pcs.content !== 'normal') return true
    }
    return false
  }

  function skip(el: Element, cs: CSSStyleDeclaration): boolean {
    const tag = el.tagName.toLowerCase()
    if (['script', 'style', 'head', 'meta', 'link', 'title', 'noscript', 'br'].includes(tag)) return true
    if (cs.display === 'none') return true
    if (cs.visibility === 'hidden' || cs.visibility === 'collapse') return true
    return false
  }

  function build(el: Element): CapturedNode | null {
    const cs = window.getComputedStyle(el)
    if (skip(el, cs)) return null
    const r = el.getBoundingClientRect()

    const children: CapturedNode[] = []
    for (const c of Array.from(el.children)) {
      const node = build(c)
      if (node) children.push(node)
    }

    const text = directText(el)
    const boxPaint = hasBoxPaint(el, cs)
    const paint = boxPaint || text.length > 0

    if (!paint && children.length === 0) return null

    const id = String(counter++)
    el.setAttribute('data-h2p-id', id)

    const op = parseFloat(cs.opacity)
    const elemRect = { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }
    const node: CapturedNode = {
      id,
      tag: el.tagName.toLowerCase(),
      name: nameOf(el, text),
      rect: elemRect,
      opacity: Number.isFinite(op) ? Math.min(1, Math.max(0, op)) : 1,
      paint,
      boxPaint,
      children,
    }
    if (text.length > 0) node.text = textInfoOf(el, cs, text, elemRect)
    return node
  }

  const root =
    build(document.body) ??
    ({
      id: String(counter++),
      tag: 'body',
      name: 'body',
      rect: { x: 0, y: 0, width: cssWidth, height: cssHeight },
      opacity: 1,
      paint: false,
      boxPaint: false,
      children: [],
    } as CapturedNode)
  root.rect = { x: 0, y: 0, width: cssWidth, height: cssHeight }

  return { cssWidth, cssHeight, root }
}
