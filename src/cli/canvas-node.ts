/**
 * Node 端的 canvas 工厂初始化。CLI 入口在跑任何业务代码之前必须先调用 initNodeCanvas()。
 */
import { createCanvas as napiCreate, loadImage as napiLoad, type Canvas as NapiCanvas, type Image as NapiImage } from '@napi-rs/canvas'
import { initializeCanvas as agInitializeCanvas } from 'ag-psd'
import { setCanvasFactory, type CanvasLike, type ImageLike } from '../core/canvas/factory'

let inited = false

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
