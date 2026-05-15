import { writePsd } from 'ag-psd'
import JSZip from 'jszip'
import type { PsdDocument, LayerInfo, ExportOptions, LayerExportData, IRDocument } from '../psd/types'
import { flattenLayers } from '../psd/parser'
import { psdToIRDocument } from '../ir/converter'
import { executeRules } from '../rules/engine'
import { generatePrefabFile } from './cocos/generator'
import { applySemanticAnalysis } from '../ai/semantic'

export async function exportPsd(document: PsdDocument): Promise<Blob> {
  // Rebuild PSD structure from current layers
  const psdData = {
    width: document.width,
    height: document.height,
    channels: document.channels,
    bitsPerChannel: document.bitsPerChannel,
    colorMode: document.colorMode,
    children: document.layers.map((layer) => rebuildPsdLayer(layer)),
  }

  const buffer = writePsd(psdData)
  return new Blob([buffer], { type: 'application/octet-stream' })
}

function rebuildPsdLayer(layer: LayerInfo): ReturnType<typeof Object> {
  const psdLayer: Record<string, unknown> = {
    name: layer.name,
    hidden: !layer.visible,
    opacity: Math.round(layer.opacity * 255),
    blendMode: layer.blendMode,
    left: layer.left,
    top: layer.top,
    right: layer.right,
    bottom: layer.bottom,
  }

  // Copy canvas data from original layer if available
  if (layer.originalLayer?.canvas) {
    psdLayer.canvas = layer.originalLayer.canvas
  }

  if (layer.children && layer.children.length > 0) {
    psdLayer.children = layer.children.map((child) => rebuildPsdLayer(child))
  }

  return psdLayer
}

export async function exportLayerAsPng(
  layer: LayerInfo,
  trimTransparency = true
): Promise<Blob | null> {
  const canvas = layer.originalLayer?.canvas as HTMLCanvasElement | undefined
  if (!canvas) return null

  let exportCanvas = canvas

  if (trimTransparency) {
    const trimmed = trimCanvas(canvas)
    if (trimmed) {
      exportCanvas = trimmed
    }
  }

  return new Promise((resolve) => {
    exportCanvas.toBlob((blob) => {
      resolve(blob)
    }, 'image/png')
  })
}

function trimCanvas(canvas: HTMLCanvasElement): HTMLCanvasElement | null {
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const { data, width, height } = imageData

  let minX = width
  let minY = height
  let maxX = 0
  let maxY = 0

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * 4 + 3]
      if (alpha > 0) {
        minX = Math.min(minX, x)
        minY = Math.min(minY, y)
        maxX = Math.max(maxX, x)
        maxY = Math.max(maxY, y)
      }
    }
  }

  if (minX > maxX || minY > maxY) {
    return null // Fully transparent
  }

  const trimmedWidth = maxX - minX + 1
  const trimmedHeight = maxY - minY + 1

  const trimmedCanvas = document.createElement('canvas')
  trimmedCanvas.width = trimmedWidth
  trimmedCanvas.height = trimmedHeight

  const trimmedCtx = trimmedCanvas.getContext('2d')
  if (!trimmedCtx) return null

  trimmedCtx.drawImage(
    canvas,
    minX,
    minY,
    trimmedWidth,
    trimmedHeight,
    0,
    0,
    trimmedWidth,
    trimmedHeight
  )

  return trimmedCanvas
}

export function generateLayoutJson(document: PsdDocument): LayerExportData[] {
  function convertLayer(layer: LayerInfo): LayerExportData {
    const data: LayerExportData = {
      name: layer.name,
      path: layer.path,
      x: layer.left,
      y: layer.top,
      width: layer.width,
      height: layer.height,
      visible: layer.visible,
      opacity: layer.opacity,
      type: layer.type,
    }

    if (layer.children && layer.children.length > 0) {
      data.children = layer.children.map(convertLayer)
    }

    return data
  }

  return document.layers.map(convertLayer)
}

export function generatePreviewHtml(
  document: PsdDocument,
  images: Map<string, string>
): string {
  const layersHtml = generateLayerHtml(document.layers, images)

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${document.fileName} - 预览</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      background: #1a1a2e;
      min-height: 100vh;
      display: flex;
      justify-content: center;
      align-items: center;
      padding: 20px;
      font-family: system-ui, sans-serif;
    }
    .preview-container {
      position: relative;
      width: ${document.width}px;
      height: ${document.height}px;
      background: repeating-conic-gradient(#2a2a4a 0% 25%, #1a1a2e 0% 50%) 50% / 20px 20px;
      box-shadow: 0 20px 60px rgba(0,0,0,0.5);
      border-radius: 8px;
      overflow: hidden;
    }
    .layer {
      position: absolute;
    }
    .layer img {
      display: block;
      width: 100%;
      height: 100%;
    }
    .info {
      position: fixed;
      top: 20px;
      left: 20px;
      background: rgba(0,0,0,0.8);
      color: white;
      padding: 15px 20px;
      border-radius: 8px;
      font-size: 14px;
    }
    .info h2 { margin-bottom: 8px; color: #f97316; }
    .info p { opacity: 0.8; }
  </style>
</head>
<body>
  <div class="info">
    <h2>${document.fileName}</h2>
    <p>尺寸: ${document.width} × ${document.height}</p>
    <p>导出时间: ${new Date().toLocaleString('zh-CN')}</p>
  </div>
  <div class="preview-container">
${layersHtml}
  </div>
</body>
</html>`
}

function generateLayerHtml(
  layers: LayerInfo[],
  images: Map<string, string>,
  indent = 2
): string {
  const spaces = '  '.repeat(indent)
  let html = ''

  for (const layer of layers) {
    if (!layer.visible) continue

    if (layer.type === 'group' && layer.children) {
      html += generateLayerHtml(layer.children, images, indent)
    } else {
      const imagePath = images.get(layer.path)
      if (imagePath) {
        html += `${spaces}<div class="layer" style="left: ${layer.left}px; top: ${layer.top}px; width: ${layer.width}px; height: ${layer.height}px; opacity: ${layer.opacity};">\n`
        html += `${spaces}  <img src="${imagePath}" alt="${layer.name}">\n`
        html += `${spaces}</div>\n`
      }
    }
  }

  return html
}

export async function exportAll(
  document: PsdDocument,
  options: ExportOptions
): Promise<Blob> {
  const zip = new JSZip()
  const prefix = options.outputPrefix || document.fileName.replace('.psd', '')

  // Export PSD
  if (options.exportPsd) {
    const psdBlob = await exportPsd(document)
    zip.file(`${prefix}.psd`, psdBlob)
  }

  // Export PNGs
  const imageMap = new Map<string, string>()
  if (options.exportPng) {
    const pngFolder = zip.folder('images')
    const layers = flattenLayers(document.layers).filter(
      (l) => l.type !== 'group' && l.visible
    )

    for (const layer of layers) {
      const blob = await exportLayerAsPng(layer, options.trimTransparency)
      if (blob) {
        const fileName = sanitizeFileName(layer.path) + '.png'
        pngFolder?.file(fileName, blob)
        imageMap.set(layer.path, `images/${fileName}`)
      }
    }
  }

  // Export JSON
  if (options.exportJson) {
    const layoutData = generateLayoutJson(document)
    const jsonContent = JSON.stringify(
      {
        fileName: document.fileName,
        width: document.width,
        height: document.height,
        exportTime: new Date().toISOString(),
        layers: layoutData,
      },
      null,
      2
    )
    zip.file(`${prefix}_layout.json`, jsonContent)
  }

  // Export HTML Preview
  if (options.exportHtml) {
    const htmlContent = generatePreviewHtml(document, imageMap)
    zip.file(`${prefix}_preview.html`, htmlContent)
  }

  // Export Cocos Creator Prefab
  if (options.exportCocosPrefab) {
    const prefabResult = generateCocosPrefabFromPsd(document)
    zip.file(prefabResult.fileName, prefabResult.content)
    
    // Also export the IR JSON for debugging/reference
    zip.file(`${prefix}_ir.json`, JSON.stringify(prefabResult.irDocument, null, 2))
  }

  return zip.generateAsync({ type: 'blob' })
}

/**
 * 从 PSD 文档生成 Cocos Creator Prefab
 * 
 * 完整流程:
 * 1. PSD → IR 转换
 * 2. 规则引擎优化（确定性转换）
 * 3. 语义分析（UI 模式识别）
 * 4. Prefab 生成
 */
export function generateCocosPrefabFromPsd(document: PsdDocument): {
  fileName: string
  content: string
  irDocument: IRDocument
} {
  // 1. 转换为 IR
  const irDoc = psdToIRDocument(document)
  
  // 2. 应用规则引擎优化（确定性转换）
  const { document: rulesOptimizedIR } = executeRules(irDoc)
  
  // 3. 应用语义分析（UI 模式识别）
  const semanticOptimizedIR = applySemanticAnalysis(rulesOptimizedIR)
  
  // 4. 生成 Prefab
  const { fileName, content } = generatePrefabFile(semanticOptimizedIR)
  
  return {
    fileName,
    content,
    irDocument: semanticOptimizedIR
  }
}

function sanitizeFileName(path: string): string {
  return path
    .replace(/\//g, '_')
    .replace(/[<>:"|?*]/g, '')
    .replace(/\s+/g, '_')
}
