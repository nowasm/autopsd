/**
 * html2psd 编排：HTML/URL → 分层 PSD（Buffer）。
 *
 *   capture（Playwright 抽 DOM）→ buildIR（分层/剪枝）→ buildPsd（→ag-psd 图层）
 *   → writePsd（写出二进制）
 */
import { writePsd } from 'ag-psd'
import { captureLayout } from './capture'
import { buildIR } from './layering'
import { buildPsd } from './writer'
import type { FontResolver } from './layout-types'

export interface Html2PsdOptions {
  /** viewport 宽，默认 1440 */
  viewportWidth?: number
  /** viewport 高，默认 900 */
  viewportHeight?: number
  /** 导出缩放，默认 1 */
  scale?: number
  /** 只捕获首屏，默认 false（整页） */
  viewportOnly?: boolean
  /** 文字输出为可编辑文字层（背景另成像素层），默认 false（文字栅格化高保真） */
  editableText?: boolean
  /** 字体面解析器（editable 模式用）：按字重选到确切字体的 PostScript 名 */
  resolveFont?: FontResolver
  /** 等待：毫秒数字串 或 CSS selector */
  wait?: string
  onProgress?: (msg: string) => void
}

export interface Html2PsdResult {
  buffer: Buffer
  width: number
  height: number
  /** 顶层图层数（不含嵌套），便于调用方打日志 */
  topLayerCount: number
}

/** PSB 阈值，与项目其它写出口径一致：层数过多 / 尺寸过大时切大文档格式 */
const PSB_LAYER_THRESHOLD = 2000

export async function htmlToPsd(
  input: string,
  opts: Html2PsdOptions = {}
): Promise<Html2PsdResult> {
  const scale = opts.scale && opts.scale > 0 ? opts.scale : 1
  const editableText = opts.editableText ?? false
  const tree = await captureLayout(input, {
    viewportWidth: opts.viewportWidth ?? 1440,
    viewportHeight: opts.viewportHeight ?? 900,
    scale,
    viewportOnly: opts.viewportOnly ?? false,
    editableText,
    wait: opts.wait,
    onProgress: opts.onProgress,
  })

  opts.onProgress?.('building layer tree…')
  const ir = buildIR(tree)

  opts.onProgress?.('rasterizing & assembling PSD…')
  const psd = await buildPsd(ir, scale, opts.resolveFont)

  const topLayerCount = psd.children?.length ?? 0
  const needsPsb =
    countLayers(psd.children) > PSB_LAYER_THRESHOLD ||
    psd.width > 30000 ||
    psd.height > 30000

  opts.onProgress?.('writing PSD…')
  const bytes = writePsd(psd, {
    psb: needsPsb,
    // 每层裁到非透明包围盒，隔离截图多是大透明画布里的小块，能显著瘦身。
    trimImageData: true,
    // editable 模式新建文字层的 EngineData 跨 PS 版本易读错，让 PS 按字符重排。
    ...(editableText ? { invalidateTextLayers: true } : {}),
  })

  return {
    buffer: Buffer.from(bytes),
    width: psd.width,
    height: psd.height,
    topLayerCount,
  }
}

function countLayers(layers: import('ag-psd').Layer[] | undefined): number {
  let n = 0
  for (const l of layers ?? []) {
    n += 1
    if (l.children) n += countLayers(l.children)
  }
  return n
}
