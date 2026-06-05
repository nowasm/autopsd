/**
 * Node 端的 canvas 工厂初始化。CLI 入口在跑任何业务代码之前必须先调用 initNodeCanvas()。
 */
import { createCanvas as napiCreate, loadImage as napiLoad, GlobalFonts, type Canvas as NapiCanvas, type Image as NapiImage } from '@napi-rs/canvas'
import { initializeCanvas as agInitializeCanvas } from 'ag-psd'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setCanvasFactory, type CanvasLike, type ImageLike } from '../core/canvas/factory'
import { FontIndex } from './font-index'

let inited = false

/** 各平台系统字体目录 —— napi-canvas 不会自动读系统字体，渲染只用「已注册」的字体。 */
function systemFontDirs(): string[] {
  const home = homedir()
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || join(home, 'AppData', 'Local')
    return ['C:/Windows/Fonts', join(local, 'Microsoft', 'Windows', 'Fonts')]
  }
  if (process.platform === 'darwin') {
    return ['/System/Library/Fonts', '/Library/Fonts', join(home, 'Library', 'Fonts')]
  }
  return ['/usr/share/fonts', '/usr/local/share/fonts', join(home, '.fonts'), join(home, '.local/share/fonts')]
}

export interface FontSetup {
  /** napi-canvas 实际注册成功的字体文件数（供预览渲染） */
  count: number
  /** 字体面索引：按 family + 字重解析到确切 PostScript 名（供 PSD 文字层选真实字重） */
  index: FontIndex
}

/**
 * 把系统字体目录 + 额外目录注册进 napi-canvas（供预览渲染），同时解析这些字体的
 * name/OS2 表建立字体面索引（供 PSD 文字层按字重选到确切字体）。
 * 系统目录加载很快（实测 Windows ~360 个字体注册 ~14ms、索引解析 <1s）。重复调用安全。
 */
export function registerFonts(extraDirs: string[] = []): FontSetup {
  const index = new FontIndex()
  let count = 0
  for (const dir of [...systemFontDirs(), ...extraDirs]) {
    if (!dir || !existsSync(dir)) continue
    try {
      count += GlobalFonts.loadFontsFromDir(dir)
    } catch {
      /* 跳过加载失败的目录 */
    }
    index.addDir(dir)
  }
  return { count, index }
}

export function initNodeCanvas(): void {
  if (inited) return
  // ag-psd 有自己独立的 canvas 注入入口,跟 autopsd 自己的 factory 各管各的;
  // 不调这行 readPsd 会抛 "Canvas not initialized"。
  agInitializeCanvas(napiCreate as unknown as (width: number, height: number) => HTMLCanvasElement)
  setCanvasFactory({
    createCanvas(width, height): CanvasLike {
      return napiCreate(width, height) as unknown as CanvasLike
    },
    async loadImage(src): Promise<ImageLike> {
      // 入参可能是 data URL 字符串、普通 URL、Buffer/Uint8Array
      let input: Buffer | string
      if (typeof src === 'string') {
        if (src.startsWith('data:')) {
          const comma = src.indexOf(',')
          const b64 = comma >= 0 ? src.slice(comma + 1) : src
          input = Buffer.from(b64, 'base64')
        } else {
          input = src
        }
      } else {
        input = Buffer.from(src)
      }
      const img: NapiImage = await napiLoad(input as Buffer | string)
      return img as unknown as ImageLike
    },
  })
  inited = true
}

// 类型 re-export，方便 CLI 内部判定使用
export type { NapiCanvas, NapiImage }
