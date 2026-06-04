/**
 * 临时静态文件服务器 —— 给「本地多文件 HTML 设计稿」用。
 *
 * 很多设计稿（尤其 React/JSX + Babel standalone）会在运行时用 XHR/fetch 拉
 * 同目录的 .jsx / .js / 图片。浏览器在 file:// 协议下会被 CORS 拦掉这些请求，
 * 导致页面渲染不出来。所以本地文件统一用一个 ephemeral http server 起在
 * 127.0.0.1 上，再用 http:// 导航，结束即关。
 */
import { createServer, type Server } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, relative, isAbsolute } from 'node:path'
import { AddressInfo } from 'node:net'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.jsx': 'text/javascript; charset=utf-8',
  '.ts': 'text/javascript; charset=utf-8',
  '.tsx': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
}

export interface StaticServer {
  /** 形如 http://127.0.0.1:54321 */
  origin: string
  close: () => Promise<void>
}

/** 在给定根目录上起一个只读静态服务器，监听随机空闲端口。 */
export function startStaticServer(rootDir: string): Promise<StaticServer> {
  const root = normalize(rootDir)

  const server: Server = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent((req.url ?? '/').split('?')[0])
      const rel = pathname.replace(/^\/+/, '') || 'index.html'
      const filePath = normalize(join(root, rel))

      // 防目录穿越：解析后的路径必须仍在 root 内
      const within = relative(root, filePath)
      if (within.startsWith('..') || isAbsolute(within)) {
        res.writeHead(403)
        res.end('forbidden')
        return
      }

      const data = await readFile(filePath)
      res.writeHead(200, {
        'Content-Type': MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      })
      res.end(data)
    } catch {
      res.writeHead(404)
      res.end('not found')
    }
  })

  return new Promise<StaticServer>((resolve, reject) => {
    server.on('error', reject)
    // 端口 0 = 让操作系统分配一个空闲端口
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo
      resolve({
        origin: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise<void>((res) => {
            server.close(() => res())
          }),
      })
    })
  })
}
