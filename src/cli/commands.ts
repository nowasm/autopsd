/**
 * CLI 命令实现：rename / spec / auto
 *
 * 全部基于 src/core/* 里已有的纯逻辑，只在边界处理 Node 特有的 IO。
 */
import { readFile, writeFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'

import { parsePsdBuffer, getDocumentCompositeForAI } from '../core/psd/parser'
import { exportPsd } from '../core/export/exporter'
import { htmlToPsd } from '../core/html/html2psd'
import { registerFonts } from './canvas-node'
import {
  applyMultipleSuggestions,
  resolveSuggestionTargets,
} from '../core/transform/operations'
import {
  buildPrompts,
  buildFunctionalSpecPrompts,
  generateThumbnail,
} from '../core/ai/prompts'
import {
  getAdapter,
  getDefaultEndpoint,
  type AIRequest,
  type AIResponse,
} from '../core/ai/bridge'
import { runClaudeCliRequest } from './claude-cli-node'
import type { PsdDocument } from '../core/psd/types'
import type { AIProvider } from '../store/settingsStore'

export interface CommonCliOptions {
  provider: string
  apiKey: string
  apiEndpoint?: string
  model?: string
  cliPath: string
  verbose?: boolean
}

export interface RenameOptions extends CommonCliOptions {
  output?: string
  dryRun?: boolean
  json?: boolean
}

export interface SpecOptions extends CommonCliOptions {
  output?: string
}

export interface AutoOptions extends CommonCliOptions {
  outPsd?: string
  outSpec?: string
}

export interface Html2PsdCliOptions {
  output?: string
  viewport?: string
  scale?: string
  viewportOnly?: boolean
  editableText?: boolean
  fonts?: string[]
  wait?: string
  verbose?: boolean
}

function log(opts: CommonCliOptions, message: string): void {
  if (opts.verbose) console.error(`[autopsd] ${message}`)
}

async function callAI(
  opts: CommonCliOptions,
  request: AIRequest
): Promise<AIResponse> {
  if (opts.provider === 'claude-cli') {
    return runClaudeCliRequest(request, {
      cliPath: opts.cliPath,
      model: opts.model,
    })
  }
  const adapter = getAdapter(opts.provider as AIProvider)
  const endpoint =
    opts.apiEndpoint ?? getDefaultEndpoint(opts.provider as AIProvider)
  if (!opts.apiKey) {
    throw new Error(
      `provider "${opts.provider}" 需要 API Key（用 --api-key 传入，或设置环境变量 AUTOPSD_API_KEY）`
    )
  }
  return adapter.sendRequest(request, opts.apiKey, endpoint, opts.model ?? '')
}

async function loadDoc(inputPath: string): Promise<PsdDocument> {
  const absPath = resolve(inputPath)
  const buf = await readFile(absPath)
  const arrayBuffer = buf.buffer.slice(
    buf.byteOffset,
    buf.byteOffset + buf.byteLength
  ) as ArrayBuffer
  return parsePsdBuffer(arrayBuffer, basename(absPath))
}

async function makeImageUrl(doc: PsdDocument): Promise<string | undefined> {
  const composite = getDocumentCompositeForAI(doc)
  if (!composite) return undefined
  try {
    return await generateThumbnail(composite, 1024, 1024, 0.85)
  } catch (err) {
    console.error(
      `[autopsd] failed to generate thumbnail: ${err instanceof Error ? err.message : err}`
    )
    return undefined
  }
}

function stripCodeFence(text: string): string {
  const m = text.match(/^```(?:markdown|md)?\s*\n?([\s\S]*?)\n?```\s*$/i)
  return m ? m[1].trim() : text
}

// ---------------------------------------------------------------- rename

export async function runRename(input: string, opts: RenameOptions): Promise<void> {
  log(opts, `loading PSD: ${input}`)
  const doc = await loadDoc(input)
  log(opts, `parsed ${doc.layers.length} top-level layer(s), provider=${opts.provider}`)

  const { systemPrompt, userPrompt } = buildPrompts(
    { systemPrompt: '', userPromptTemplate: '', useCustom: false },
    doc
  )

  log(opts, 'rendering composite image for AI…')
  const imageUrl = await makeImageUrl(doc)

  log(opts, 'calling AI…')
  const response = await callAI(opts, { systemPrompt, userPrompt, imageUrl })
  log(opts, `got ${response.suggestions.length} suggestion(s)`)

  if (opts.json) {
    process.stdout.write(
      JSON.stringify(
        {
          suggestions: response.suggestions,
          componentSuggestions: response.componentSuggestions,
          summary: response.summary,
        },
        null,
        2
      ) + '\n'
    )
  }

  if (opts.dryRun) return

  const resolved = resolveSuggestionTargets(response.suggestions, doc.layers)
  const newLayers = applyMultipleSuggestions(doc.layers, resolved)
  const updatedDoc: PsdDocument = { ...doc, layers: newLayers }

  const outputPath = resolve(
    opts.output ?? input.replace(/\.psd$/i, '.cleaned.psd')
  )
  const blob = await exportPsd(updatedDoc)
  const outBuf = Buffer.from(await blob.arrayBuffer())
  await writeFile(outputPath, outBuf)

  log(opts, `wrote ${outputPath}`)
  if (!opts.json) console.log(outputPath)
}

// ---------------------------------------------------------------- spec

export async function runSpec(input: string, opts: SpecOptions): Promise<void> {
  log(opts, `loading PSD: ${input}`)
  const doc = await loadDoc(input)
  log(opts, `parsed ${doc.layers.length} top-level layer(s), provider=${opts.provider}`)

  const { systemPrompt, userPrompt } = buildFunctionalSpecPrompts(doc)

  log(opts, 'rendering composite image for AI…')
  const imageUrl = await makeImageUrl(doc)

  log(opts, 'calling AI…')
  const response = await callAI(opts, { systemPrompt, userPrompt, imageUrl })
  const spec = stripCodeFence(response.rawContent.trim())

  if (!spec) throw new Error('AI 返回为空')

  if (opts.output) {
    const outputPath = resolve(opts.output)
    await writeFile(outputPath, spec, 'utf8')
    log(opts, `wrote ${outputPath}`)
    console.log(outputPath)
  } else {
    process.stdout.write(spec + '\n')
  }
}

// ---------------------------------------------------------------- auto

export async function runAuto(input: string, opts: AutoOptions): Promise<void> {
  const outPsd = opts.outPsd ?? input.replace(/\.psd$/i, '.cleaned.psd')
  const outSpec = opts.outSpec ?? input.replace(/\.psd$/i, '.spec.md')

  log(opts, 'step 1/2: rename + 另存 PSD')
  await runRename(input, { ...opts, output: outPsd })

  log(opts, 'step 2/2: 基于整理后的 PSD 生成 UI 实装规范')
  await runSpec(outPsd, { ...opts, output: outSpec })
}

// ---------------------------------------------------------------- html2psd

/** 解析 "1440x900" → {width,height}；非法则返回默认 1440x900 */
function parseViewport(value?: string): { width: number; height: number } {
  const m = (value ?? '').match(/^(\d+)x(\d+)$/i)
  if (m) return { width: Number(m[1]), height: Number(m[2]) }
  return { width: 1440, height: 900 }
}

/** 为 URL / 文件输入推导一个默认输出文件名（去 querystring、非法字符） */
function defaultHtmlOutput(input: string): string {
  if (/^https?:\/\//i.test(input)) {
    try {
      const u = new URL(input)
      const host = u.hostname.replace(/^www\./, '')
      const path = u.pathname.replace(/\/+$/, '').replace(/\//g, '_')
      const base = (host + path).replace(/[\\/:*?"<>|]/g, '_') || 'page'
      return `${base}.psd`
    } catch {
      return 'page.psd'
    }
  }
  return input.replace(/\.html?$/i, '') + '.psd'
}

export async function runHtml2Psd(
  input: string,
  opts: Html2PsdCliOptions
): Promise<void> {
  const verbose = !!opts.verbose
  const onProgress = verbose
    ? (msg: string) => console.error(`[autopsd] ${msg}`)
    : undefined

  const { width, height } = parseViewport(opts.viewport)
  const scale = opts.scale ? Number(opts.scale) : 1

  if (onProgress) onProgress(`html2psd: ${input} @ ${width}x${height} scale=${scale}`)

  // 注册系统字体（+ --fonts 目录）：预览像素用真实字体，并建立字体面索引，
  // 让 PSD 文字层按字重选到确切字体（去掉 faux bold）。只在 --editable-text 下需要。
  let resolveFont: import('../core/html/layout-types').FontResolver | undefined
  if (opts.editableText) {
    const { count, index } = registerFonts(opts.fonts ?? [])
    if (onProgress) onProgress(`registered ${count} font file(s), indexed ${index.size} families`)
    // 兜底家族：覆盖不到字符时（如 ▸ 不在 Noto Sans SC 里）回退到这些广覆盖系统字体
    const fallbacks =
      process.platform === 'win32'
        ? ['Segoe UI Symbol', 'Segoe UI', 'Microsoft YaHei', 'SimSun', 'Arial', 'Segoe UI Emoji']
        : process.platform === 'darwin'
          ? ['Apple Symbols', 'PingFang SC', 'Helvetica', 'Apple Color Emoji']
          : ['Noto Sans Symbols', 'Noto Sans CJK SC', 'DejaVu Sans']
    resolveFont = (families, weight, italic, text) => {
      const runs = index.resolveRuns(families, fallbacks, weight, italic, text)
      if (runs.length === 0) return null
      return runs.map((r) => ({
        length: r.length,
        psName: r.face.psName,
        weightClass: r.face.weightClass,
        italic: r.face.italic,
      }))
    }
  }

  const result = await htmlToPsd(input, {
    viewportWidth: width,
    viewportHeight: height,
    scale: Number.isFinite(scale) && scale > 0 ? scale : 1,
    viewportOnly: !!opts.viewportOnly,
    editableText: !!opts.editableText,
    resolveFont,
    wait: opts.wait,
    onProgress,
  })

  const outputPath = resolve(opts.output ?? defaultHtmlOutput(input))
  await writeFile(outputPath, result.buffer)

  if (onProgress) {
    onProgress(
      `wrote ${outputPath} (${result.width}x${result.height}, ${result.topLayerCount} top layers)`
    )
  }
  console.log(outputPath)
}
