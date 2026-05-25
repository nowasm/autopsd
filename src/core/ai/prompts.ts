import type { PsdDocument } from '../psd/types'
import { layersToTextTree, countLayers } from '../psd/parser'
import {
  getEffectivePrompts,
  DEFAULT_FUNCTIONAL_SPEC_SYSTEM_PROMPT,
  DEFAULT_FUNCTIONAL_SPEC_USER_PROMPT_TEMPLATE,
  type PromptConfig,
} from '../../prompts'
import { createCanvas, loadImage } from '../canvas/factory'

/**
 * Generate a compressed thumbnail from base64 image
 * @param dataUrl Base64 data URL
 * @param maxWidth Maximum width (default: 1024)
 * @param maxHeight Maximum height (default: 1024)
 * @param quality JPEG quality 0-1 (default: 0.8)
 * @returns Compressed base64 data URL
 */
export async function generateThumbnail(
  dataUrl: string,
  maxWidth = 1024,
  maxHeight = 1024,
  quality = 0.8
): Promise<string> {
  const img = await loadImage(dataUrl)
  let width = img.width
  let height = img.height
  if (width > maxWidth || height > maxHeight) {
    const ratio = Math.min(maxWidth / width, maxHeight / height)
    width = Math.floor(width * ratio)
    height = Math.floor(height * ratio)
  }
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Failed to get canvas context')
  ctx.drawImage(img, 0, 0, width, height)
  return canvas.toDataURL('image/jpeg', quality)
}

export function buildUserPrompt(
  template: string,
  document: PsdDocument
): string {
  const layerTree = layersToTextTree(document.layers)
  const layerCount = countLayers(document.layers)

  return template
    .replace(/\{\{width\}\}/g, String(document.width))
    .replace(/\{\{height\}\}/g, String(document.height))
    .replace(/\{\{layerCount\}\}/g, String(layerCount))
    .replace(/\{\{layerTree\}\}/g, layerTree)
}

export function buildSystemPrompt(customPrompt: string): string {
  return customPrompt
}

/**
 * 用当前的提示词配置构建系统/用户提示词。
 * 通过 getEffectivePrompts 解析，保证 useCustom: false 时永远拿到最新的
 * 代码默认值，而不是 localStorage 里持久化的旧快照。
 */
export function buildPrompts(
  promptConfig: PromptConfig,
  document: PsdDocument
): { systemPrompt: string; userPrompt: string } {
  const eff = getEffectivePrompts(promptConfig)
  return {
    systemPrompt: buildSystemPrompt(eff.systemPrompt),
    userPrompt: buildUserPrompt(eff.userPromptTemplate, document),
  }
}

/**
 * 构建「UI 功能实装」提示词 —— 用于在导出界面生成可喂给代码生成 AI 的实装规范。
 * 直接用代码里的默认模板，不走用户自定义（这套提示词面向程序员而不是命名规范，
 * 不需要也不应该让用户随便改）。
 */
export function buildFunctionalSpecPrompts(
  document: PsdDocument
): { systemPrompt: string; userPrompt: string } {
  return {
    systemPrompt: DEFAULT_FUNCTIONAL_SPEC_SYSTEM_PROMPT,
    userPrompt: buildUserPrompt(
      DEFAULT_FUNCTIONAL_SPEC_USER_PROMPT_TEMPLATE,
      document
    ),
  }
}
