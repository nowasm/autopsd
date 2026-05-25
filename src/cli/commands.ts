/**
 * CLI 命令实现：rename / spec / auto
 *
 * 全部基于 src/core/* 里已有的纯逻辑，只在边界处理 Node 特有的 IO。
 */
import { readFile, writeFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'

import { parsePsdBuffer, getDocumentCompositeForAI } from '../core/psd/parser'
import { exportPsd } from '../core/export/exporter'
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
