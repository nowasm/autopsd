/**
 * Runtime-pluggable canvas factory.
 *
 * Browser：默认就用 DOM API（document.createElement / new Image），代码无感。
 * Node (CLI)：启动时调用 setCanvasFactory(...) 注入 @napi-rs/canvas 适配器。
 *
 * 所有需要在 Node + Browser 双端工作的 canvas / image 创建都过这里，
 * 这样 src/core/* 里的逻辑就不再直接依赖 DOM 全局。
 */

/**
 * 实际类型在浏览器端是 HTMLCanvasElement，在 Node 端是 @napi-rs/canvas 的 Canvas。
 * 两边 API 高度相似（getContext('2d') / drawImage / toDataURL / width / height / fillStyle / ...），
 * 业务代码统一按 HTMLCanvasElement 来用，CLI 那边做一次结构性 cast。
 */
export type CanvasLike = HTMLCanvasElement

/**
 * 同上：HTMLImageElement 在 Node 端由 @napi-rs/canvas 的 Image 实现，
 * 业务代码只用到 width / height / 作为 drawImage 的源。
 */
export type ImageLike = HTMLImageElement

export interface CanvasFactory {
  createCanvas(width: number, height: number): CanvasLike
  loadImage(src: string | Uint8Array): Promise<ImageLike>
}

/** 浏览器默认实现：如果运行时存在 DOM 就直接用，业务代码零配置即可工作。 */
const browserFactory: CanvasFactory | null =
  typeof document !== 'undefined' && typeof Image !== 'undefined'
    ? {
        createCanvas(width, height) {
          const c = document.createElement('canvas')
          c.width = width
          c.height = height
          return c
        },
        loadImage(src) {
          if (typeof src !== 'string') {
            return Promise.reject(
              new Error('browser canvas factory only accepts data URL / URL strings')
            )
          }
          return new Promise<ImageLike>((resolve, reject) => {
            const img = new Image()
            img.onload = () => resolve(img)
            img.onerror = () => reject(new Error('failed to load image'))
            img.src = src
          })
        },
      }
    : null

let active: CanvasFactory | null = browserFactory

/**
 * 替换当前的 canvas 工厂 —— Node CLI 在启动时调用一次。
 * 多次调用允许（用于测试桩替换等场景）。
 */
export function setCanvasFactory(factory: CanvasFactory): void {
  active = factory
}

function ensure(): CanvasFactory {
  if (!active) {
    throw new Error(
      'canvas factory not configured. ' +
        '在 Node 环境下，CLI 入口需要先调用 setCanvasFactory(...)（见 src/cli/canvas-node.ts）。'
    )
  }
  return active
}

export function createCanvas(width: number, height: number): CanvasLike {
  return ensure().createCanvas(width, height)
}

export function loadImage(src: string | Uint8Array): Promise<ImageLike> {
  return ensure().loadImage(src)
}
