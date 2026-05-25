import type { Plugin, Connect } from 'vite'
import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

interface ClaudeCliRequestBody {
  systemPrompt?: string
  userPrompt: string
  model?: string
  imageBase64?: string
  imageMime?: string
  cliPath?: string
  extraArgs?: string[]
  permissionMode?: string
  timeoutMs?: number
}

interface ClaudeCliResponseBody {
  content: string
  raw?: unknown
  command?: string
  durationMs?: number
}

const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000

function readJsonBody(req: Connect.IncomingMessage): Promise<ClaudeCliRequestBody> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolve(raw ? JSON.parse(raw) : ({} as ClaudeCliRequestBody))
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
  })
}

async function writeTempImage(base64: string, mime: string): Promise<string> {
  const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png'
  const filePath = join(tmpdir(), `autopsd-${randomUUID()}.${ext}`)
  const data = base64.includes(',') ? base64.split(',')[1] : base64
  await fs.writeFile(filePath, Buffer.from(data, 'base64'))
  return filePath
}

function runClaudeCli(
  cliPath: string,
  args: string[],
  stdinPayload: string,
  timeoutMs: number
): Promise<{ stdout: string; stderr: string; code: number | null }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cliPath, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      // On Windows, .cmd shims require a shell to spawn correctly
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

    if (stdinPayload) {
      child.stdin.write(stdinPayload)
    }
    child.stdin.end()
  })
}

export function claudeCliPlugin(): Plugin {
  return {
    name: 'autopsd:claude-cli',
    configureServer(server) {
      server.middlewares.use('/api/claude-cli', async (req, res) => {
        // CORS / preflight (dev only)
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

        if (req.method === 'OPTIONS') {
          res.statusCode = 204
          res.end()
          return
        }

        if (req.method !== 'POST') {
          res.statusCode = 405
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Method Not Allowed' }))
          return
        }

        const startedAt = Date.now()
        let tempImagePath: string | null = null

        try {
          const body = await readJsonBody(req)
          if (!body.userPrompt) {
            res.statusCode = 400
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: 'userPrompt 不能为空' }))
            return
          }

          // 把 systemPrompt 折进 userPrompt 一起从 stdin 喂给 claude。
          //
          // 为什么不再用 --append-system-prompt：spawn 在 Windows 上要 shell:true
          // 才能跑 claude.cmd shim，shell:true 会让整条命令交给 cmd.exe 解析；
          // 一旦 systemPrompt 里有 `|`（Markdown 表格）或 `<` / `>` （占位符 /
          // 重定向符），cmd.exe 会把它们解释成管道 / 重定向，命令瞬间被腰斩，
          // Claude CLI 收到的就是残废 argv，最终打出
          // 「Commands are in the form `/command [args]`」。
          //
          // stdin 走原始字节流、不经过任何 shell 解析，长 prompt 想怎么写都行。
          const promptParts: string[] = []
          if (body.systemPrompt) {
            promptParts.push(body.systemPrompt)
            promptParts.push('---')
          }
          promptParts.push(body.userPrompt)
          let userPrompt = promptParts.join('\n\n')

          if (body.imageBase64) {
            tempImagePath = await writeTempImage(body.imageBase64, body.imageMime || 'image/png')
            userPrompt = `${userPrompt}\n\n【参考图像】请使用 Read 工具查看以下图片以辅助分析:\n${tempImagePath}`
          }

          const cliPath = (body.cliPath && body.cliPath.trim()) || 'claude'
          const args: string[] = ['-p', '--output-format', 'json', '--no-session-persistence']

          if (body.model) {
            args.push('--model', body.model)
          }
          if (tempImagePath) {
            args.push('--permission-mode', body.permissionMode || 'bypassPermissions')
            args.push('--allowedTools', 'Read')
          } else if (body.permissionMode) {
            args.push('--permission-mode', body.permissionMode)
          }
          if (body.extraArgs && Array.isArray(body.extraArgs)) {
            args.push(...body.extraArgs)
          }

          const timeoutMs = body.timeoutMs && body.timeoutMs > 0 ? body.timeoutMs : DEFAULT_TIMEOUT_MS

          const { stdout, stderr, code } = await runClaudeCli(cliPath, args, userPrompt, timeoutMs)

          if (code !== 0) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({
              error: `Claude CLI 退出码 ${code}`,
              stderr: stderr.slice(0, 4000),
              stdout: stdout.slice(0, 4000),
              command: `${cliPath} ${args.join(' ')}`,
            }))
            return
          }

          // claude --output-format json 返回如:
          // { "type": "result", "subtype": "success", "result": "...", "session_id": "...", ... }
          let content = ''
          let parsed: unknown = null
          try {
            parsed = JSON.parse(stdout)
            const obj = parsed as Record<string, unknown>
            if (typeof obj.result === 'string') {
              content = obj.result
            } else if (typeof obj.content === 'string') {
              content = obj.content
            } else if (Array.isArray(obj.messages)) {
              // Best-effort fallback
              content = JSON.stringify(parsed)
            } else {
              content = stdout
            }
          } catch {
            // 不是 JSON，直接当文本
            content = stdout
          }

          const payload: ClaudeCliResponseBody = {
            content,
            raw: parsed,
            command: `${cliPath} ${args.map((a) => (a.includes(' ') ? JSON.stringify(a) : a)).join(' ')}`,
            durationMs: Date.now() - startedAt,
          }

          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(payload))
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: message }))
        } finally {
          if (tempImagePath) {
            fs.unlink(tempImagePath).catch(() => { /* ignore */ })
          }
        }
      })
    },
  }
}
