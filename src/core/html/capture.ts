/**
 * 用 Playwright（chromium）加载 HTML 文件 / URL，在页面上下文里遍历 DOM，
 * 抽出一棵可序列化的 LayoutTree（几何 + 样式子集 + 文本 + 图片信息）。
 *
 * playwright 懒加载：只有跑 html2psd 才 import，避免拖慢其它 CLI 命令的启动，
 * 也让没装浏览器的用户在用 rename/spec/auto 时完全无感。
 */
import { existsSync } from 'node:fs'
import { resolve, dirname, basename } from 'node:path'
import type { LayoutNode, LayoutTree } from './layout-types'
import { startStaticServer, type StaticServer } from './serve'

export interface CaptureOptions {
  /** viewport 宽度（CSS px） */
  viewportWidth: number
  /** viewport 高度（CSS px） */
  viewportHeight: number
  /** 导出缩放，写进 LayoutTree.scale，供后续坐标换算 / 自绘用 */
  scale: number
  /** true 时只捕获首屏 viewport，否则捕获整页 scrollHeight */
  viewportOnly: boolean
  /** 等待条件：纯数字字符串 = 额外等待毫秒；否则当成 CSS selector 等待出现 */
  wait?: string
  /** 进度回调（打到 stderr） */
  onProgress?: (msg: string) => void
}

/**
 * 解析输入，返回导航地址。本地 .html 文件会以其所在目录起一个临时静态服务器，
 * 用 http:// 导航 —— 否则 file:// 下浏览器会因 CORS 拦掉 JSX/JS 的 XHR 请求，
 * 导致 React/Babel 这类运行时渲染的设计稿出不来。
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

/** 收集树里所有需要内联的图片 URL（img src + 背景图 url），去重、跳过已是 data: 的。 */
function collectImageUrls(root: LayoutNode): string[] {
  const set = new Set<string>()
  const visit = (n: LayoutNode): void => {
    for (const src of [n.imgSrc, n.bgImageSrc]) {
      if (src && !src.startsWith('data:')) set.add(src)
    }
    n.children.forEach(visit)
  }
  visit(root)
  return [...set]
}

/** 把树里的 imgSrc / bgImageSrc 替换为已抓取的 data URL（抓不到的保持原值）。 */
function applyResolvedUrls(root: LayoutNode, map: Record<string, string | null>): void {
  const visit = (n: LayoutNode): void => {
    if (n.imgSrc && map[n.imgSrc]) n.imgSrc = map[n.imgSrc] as string
    if (n.bgImageSrc && map[n.bgImageSrc]) n.bgImageSrc = map[n.bgImageSrc] as string
    n.children.forEach(visit)
  }
  visit(root)
}

/**
 * 在页面上下文里把一批 URL 抓成 data URL。同源（经临时服务器）/跨源可 fetch 的
 * 都能拿到，避免 Node 侧再依赖那个随后会被关掉的临时服务器或处理 CORS。
 */
async function resolveUrlsToDataUrls(urls: string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {}
  await Promise.all(
    urls.map(async (u) => {
      try {
        const res = await fetch(u)
        if (!res.ok) {
          out[u] = null
          return
        }
        const blob = await res.blob()
        out[u] = await new Promise<string | null>((resolve) => {
          const fr = new FileReader()
          fr.onload = () => resolve(typeof fr.result === 'string' ? fr.result : null)
          fr.onerror = () => resolve(null)
          fr.readAsDataURL(blob)
        })
      } catch {
        out[u] = null
      }
    })
  )
  return out
}

export async function captureLayout(
  input: string,
  opts: CaptureOptions
): Promise<LayoutTree> {
  const { url, server } = await resolveTarget(input, opts.onProgress)

  let browser: Awaited<ReturnType<typeof import('playwright').chromium.launch>> | null = null
  try {
    opts.onProgress?.(`launching chromium…`)

    // 懒加载 + 友好报错：没装 playwright 或没下载浏览器时给出可操作提示。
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
      deviceScaleFactor: 1,
    })
    opts.onProgress?.(`navigating: ${url}`)
    await page.goto(url, { waitUntil: 'networkidle' })

    if (opts.wait) {
      if (/^\d+$/.test(opts.wait)) {
        await page.waitForTimeout(Number(opts.wait))
      } else {
        opts.onProgress?.(`waiting for selector: ${opts.wait}`)
        await page.waitForSelector(opts.wait, { timeout: 15000 })
      }
    }

    opts.onProgress?.('walking DOM…')
    const raw = await page.evaluate(walkDom, {
      viewportOnly: opts.viewportOnly,
    })

    // 趁页面 / 临时服务器还活着，在页面里把所有图片抓成 data URL 内联进树。
    // 否则 writer 阶段再去 fetch 时，临时静态服务器已经在 finally 里关掉了
    //（图片 src 是 http://127.0.0.1:<随机端口>/...），会全部拉空。
    const urls = collectImageUrls(raw.root)
    if (urls.length > 0) {
      opts.onProgress?.(`inlining ${urls.length} image(s)…`)
      const dataMap = await page.evaluate(resolveUrlsToDataUrls, urls)
      applyResolvedUrls(raw.root, dataMap)
    }

    return {
      canvasWidth: raw.canvasWidth,
      canvasHeight: raw.canvasHeight,
      scale: opts.scale,
      root: raw.root,
    }
  } finally {
    if (browser) await browser.close()
    if (server) await server.close()
  }
}

/**
 * 在浏览器上下文里执行：遍历 document.body 子树，产出 LayoutNode 树。
 *
 * ⚠️ 这个函数被 Playwright 序列化后在页面里运行，**不能**引用任何外部闭包变量
 * 或 Node API；只能用浏览器全局（document / window / getComputedStyle）。
 * 入参与返回值必须可 JSON 序列化。
 */
function walkDom(args: { viewportOnly: boolean }): {
  canvasWidth: number
  canvasHeight: number
  root: LayoutNode
} {
  const scrollX = window.scrollX
  const scrollY = window.scrollY
  const docEl = document.documentElement
  const canvasWidth = Math.ceil(window.innerWidth)
  const canvasHeight = args.viewportOnly
    ? Math.ceil(window.innerHeight)
    : Math.max(Math.ceil(docEl.scrollHeight), Math.ceil(window.innerHeight))

  function firstUrl(cssValue: string): string {
    // 从 background-image / 类似值里抽第一个 url(...)
    const m = cssValue.match(/url\((['"]?)(.*?)\1\)/i)
    return m ? m[2] : ''
  }

  function directText(el: Element): string {
    let s = ''
    for (const node of Array.from(el.childNodes)) {
      if (node.nodeType === 3 /* TEXT_NODE */) s += node.textContent ?? ''
    }
    return s.replace(/\s+/g, ' ').trim()
  }

  function isRenderable(el: Element, cs: CSSStyleDeclaration, rect: DOMRect): boolean {
    if (cs.display === 'none') return false
    if (cs.visibility === 'hidden' || cs.visibility === 'collapse') return false
    // 脚本 / 样式 / 头部等非可视元素直接跳过
    const tag = el.tagName.toLowerCase()
    if (
      tag === 'script' ||
      tag === 'style' ||
      tag === 'head' ||
      tag === 'meta' ||
      tag === 'link' ||
      tag === 'title' ||
      tag === 'noscript'
    ) {
      return false
    }
    // 尺寸为 0 且无子元素 → 不产出（纯占位）
    if (rect.width <= 0 && rect.height <= 0 && el.childElementCount === 0) {
      return false
    }
    return true
  }

  function build(el: Element): LayoutNode | null {
    const cs = window.getComputedStyle(el)
    const r = el.getBoundingClientRect()
    if (!isRenderable(el, cs, r)) return null

    const tag = el.tagName.toLowerCase()
    const style = {
      backgroundColor: cs.backgroundColor,
      backgroundImage: cs.backgroundImage,
      borderTopWidth: cs.borderTopWidth,
      borderRightWidth: cs.borderRightWidth,
      borderBottomWidth: cs.borderBottomWidth,
      borderLeftWidth: cs.borderLeftWidth,
      borderTopStyle: cs.borderTopStyle,
      borderRightStyle: cs.borderRightStyle,
      borderBottomStyle: cs.borderBottomStyle,
      borderLeftStyle: cs.borderLeftStyle,
      borderTopColor: cs.borderTopColor,
      borderRightColor: cs.borderRightColor,
      borderBottomColor: cs.borderBottomColor,
      borderLeftColor: cs.borderLeftColor,
      borderTopLeftRadius: cs.borderTopLeftRadius,
      borderTopRightRadius: cs.borderTopRightRadius,
      borderBottomRightRadius: cs.borderBottomRightRadius,
      borderBottomLeftRadius: cs.borderBottomLeftRadius,
      boxShadow: cs.boxShadow,
      opacity: cs.opacity,
      color: cs.color,
      fontFamily: cs.fontFamily,
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      fontStyle: cs.fontStyle,
      lineHeight: cs.lineHeight,
      letterSpacing: cs.letterSpacing,
      textAlign: cs.textAlign,
      textTransform: cs.textTransform,
      display: cs.display,
      position: cs.position,
      zIndex: cs.zIndex,
      overflow: cs.overflow,
      visibility: cs.visibility,
      transform: cs.transform,
    }

    let imgSrc = ''
    let imgNaturalWidth = 0
    let imgNaturalHeight = 0
    if (tag === 'img') {
      const img = el as HTMLImageElement
      imgSrc = img.currentSrc || img.src || ''
      imgNaturalWidth = img.naturalWidth || 0
      imgNaturalHeight = img.naturalHeight || 0
    }

    const bgImageSrc =
      style.backgroundImage && style.backgroundImage !== 'none'
        ? firstUrl(style.backgroundImage)
        : ''

    const children: LayoutNode[] = []
    for (const child of Array.from(el.children)) {
      const node = build(child)
      if (node) children.push(node)
    }

    return {
      tag,
      id: el.id || '',
      className: typeof el.className === 'string' ? el.className : '',
      rect: {
        x: r.left + scrollX,
        y: r.top + scrollY,
        width: r.width,
        height: r.height,
      },
      style,
      ownText: directText(el),
      imgSrc,
      imgNaturalWidth,
      imgNaturalHeight,
      bgImageSrc,
      children,
    }
  }

  const bodyNode = build(document.body)
  if (bodyNode) {
    // body 的盒子高度常小于整页 scrollHeight；把根矩形撑满画布，确保页面级
    // 背景色 / 背景图能铺满整张 PSD，而不是只盖住 body 自身那一小块。
    bodyNode.rect = { x: 0, y: 0, width: canvasWidth, height: canvasHeight }
  }
  const root: LayoutNode = bodyNode ?? {
    tag: 'body',
    id: '',
    className: '',
    rect: { x: 0, y: 0, width: canvasWidth, height: canvasHeight },
    style: window.getComputedStyle(document.body) as unknown as LayoutNode['style'],
    ownText: '',
    imgSrc: '',
    imgNaturalWidth: 0,
    imgNaturalHeight: 0,
    bgImageSrc: '',
    children: [],
  }

  return { canvasWidth, canvasHeight, root }
}
