/**
 * Node 侧直接 spawn 本机 `claude` CLI 的适配器。
 *
 * 浏览器侧 src/core/ai/bridge.ts 的 claudeCliAdapter 走的是 vite 中间件
 * POST /api/claude-cli；CLI 没有 dev server，所以这里直接 spawn 一次本地的
 * claude 命令。
 *
 * 与 vite-plugin-claude-cli.ts 的实现保持同步：systemPrompt 折进 userPrompt
 * 前面通过 stdin 喂进去（避免 Markdown 表格里的 `|` 被 cmd.exe 解析成管道）。
 */
import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

import { parseAIResponse, type AIRequest, type AIResponse } from '../core/ai/bridge'

const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000

export interface ClaudeCliOptions {
  cliPath: string
  model?: string
  timeoutMs?: number
}

async function writeTempImage(dataUrl: string): Promise<string> {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/)
  if (!match) throw new Error('image data URL is malformed')
  const mime = match[1]
  const ext = mime.includes('jpeg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png'
  const filePath = join(tmpdir(), `autopsd-${randomUUID()}.${ext}`)
  await fs.writeFile(filePath, Buffer.from(match[2], 'base64'))
  return filePath
}

function runProcess(
  cliPath: string,
  args: string[],
  stdinPayload: string,
  timeoutMs: number
): Promise<{ stdout: string; stderr: string; code: number | null }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cliPath, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    })

    let stdout = ''
    let stderr = ''
    let settled = false

    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try { child.kill('SIGKILL') } catch { /* ignore */ }
      reject(new Error(`Claude CLI 调用超时 (${timeoutMs}ms)`))
    }, timeoutMs)

    child.stdout.on('data', (d) => { stdout += d.toString('utf8') })
    child.stderr.on('data', (d) => { stderr += d.toString('utf8') })

    child.on('error', (err) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(err)
    })

    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ stdout, stderr, code })
    })

    if (stdinPayload) child.stdin.write(stdinPayload)
    child.stdin.end()
  })
}

export async function runClaudeCliRequest(
  request: AIRequest,
  opts: ClaudeCliOptions
): Promise<AIResponse> {
  let tempImagePath: string | null = null
  try {
    // systemPrompt 折进 userPrompt 前面，全部从 stdin 喂给 claude。
    const parts: string[] = []
    if (request.systemPrompt) {
      parts.push(request.systemPrompt)
      parts.push('---')
    }
    parts.push(request.userPrompt)
    let userPrompt = parts.join('\n\n')

    if (request.imageUrl) {
      tempImagePath = await writeTempImage(request.imageUrl)
      userPrompt += `\n\n【参考图像】请使用 Read 工具查看以下图片以辅助分析:\n${tempImagePath}`
    }

    const args: string[] = ['-p', '--output-format', 'json', '--no-session-persistence']
    if (opts.model) args.push('--model', opts.model)
    if (tempImagePath) {
      args.push('--permission-mode', 'bypassPermissions')
      args.push('--allowedTools', 'Read')
    }

    const { stdout, stderr, code } = await runProcess(
      opts.cliPath,
      args,
      userPrompt,
      opts.timeoutMs ?? DEFAULT_TIMEOUT_MS
    )

    if (code !== 0) {
      throw new Error(
        `Claude CLI 退出码 ${code}\n${stderr.slice(0, 4000)}`
      )
    }

    // claude --output-format json 返回 { type, subtype, result, ... }
    let content = ''
    try {
      const parsed = JSON.parse(stdout) as Record<string, unknown>
      if (typeof parsed.result === 'string') content = parsed.result
      else if (typeof parsed.content === 'string') content = parsed.content
      else content = stdout
    } catch {
      content = stdout
    }

    if (!content) {
      throw new Error('Claude CLI 未返回任何内容，请检查 CLI 是否可用且已登录')
    }

    return parseAIResponse(content)
  } finally {
    if (tempImagePath) {
      fs.unlink(tempImagePath).catch(() => { /* ignore */ })
    }
  }
}
