import type { PsdDocument } from '../psd/types'
import { layersToTextTree, countLayers } from '../psd/parser'
import type { GameEngine, EnginePromptConfig } from '../../store/settingsStore'
import { getEnginePreset } from '../../presets'

/**
 * Generate a compressed thumbnail from base64 image
 * @param dataUrl Base64 data URL
 * @param maxWidth Maximum width (default: 1024)
 * @param maxHeight Maximum height (default: 1024)
 * @param quality JPEG quality 0-1 (default: 0.8)
 * @returns Compressed base64 data URL
 */
export function generateThumbnail(
  dataUrl: string,
  maxWidth = 1024,
  maxHeight = 1024,
  quality = 0.8
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      let width = img.width
      let height = img.height

      // Calculate new dimensions
      if (width > maxWidth || height > maxHeight) {
        const ratio = Math.min(maxWidth / width, maxHeight / height)
        width = Math.floor(width * ratio)
        height = Math.floor(height * ratio)
      }

      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Failed to get canvas context'))
        return
      }

      ctx.drawImage(img, 0, 0, width, height)
      // Use JPEG for better compression
      const compressed = canvas.toDataURL('image/jpeg', quality)
      resolve(compressed)
    }
    img.onerror = () => reject(new Error('Failed to load image'))
    img.src = dataUrl
  })
}

export async function buildUserPrompt(
  template: string,
  document: PsdDocument,
  engine: GameEngine
): Promise<string> {
  const preset = getEnginePreset(engine)
  const layerTree = layersToTextTree(document.layers)
  const layerCount = countLayers(document.layers)

  return template
    .replace(/\{\{engine\}\}/g, preset.displayName)
    .replace(/\{\{width\}\}/g, String(document.width))
    .replace(/\{\{height\}\}/g, String(document.height))
    .replace(/\{\{layerCount\}\}/g, String(layerCount))
    .replace(/\{\{layerTree\}\}/g, layerTree)
    .replace(/\{\{engineRules\}\}/g, preset.namingRules.join('\n'))
}

export function buildSystemPrompt(
  customPrompt: string,
  engine: GameEngine
): string {
  const preset = getEnginePreset(engine)

  // Append engine-specific context to the system prompt
  const engineContext = `

【引擎特定规则】
引擎: ${preset.displayName}
命名规范:
${preset.namingRules.map((r) => `- ${r}`).join('\n')}

常见组件类型:
${preset.componentTypes.map((c) => `- ${c}`).join('\n')}
`

  return customPrompt + engineContext
}

/**
 * 使用引擎特定的提示词配置构建提示词
 * @param promptConfig 引擎提示词配置
 * @param document PSD 文档
 * @param engine 游戏引擎类型
 */
export async function buildPromptsForEngine(
  promptConfig: EnginePromptConfig,
  document: PsdDocument,
  engine: GameEngine
): Promise<{ systemPrompt: string; userPrompt: string }> {
  const systemPrompt = buildSystemPrompt(promptConfig.systemPrompt, engine)
  const userPrompt = await buildUserPrompt(promptConfig.userPromptTemplate, document, engine)
  
  return { systemPrompt, userPrompt }
}
