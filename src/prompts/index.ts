/**
 * 引擎提示词配置
 * 
 * 每个引擎的提示词单独存放在对应的文件中：
 * - default.ts  - 通用默认提示词
 * - cocos.ts    - Cocos Creator 提示词
 * - unity.ts    - Unity UGUI 提示词
 * - egret.ts    - Egret 白鹭引擎提示词
 * - laya.ts     - LayaAir 提示词
 */

// 导出各引擎提示词
export { DEFAULT_SYSTEM_PROMPT, DEFAULT_USER_PROMPT_TEMPLATE } from './default'
export { COCOS_SYSTEM_PROMPT, COCOS_USER_PROMPT_TEMPLATE } from './cocos'
export { UNITY_SYSTEM_PROMPT, UNITY_USER_PROMPT_TEMPLATE } from './unity'
export { EGRET_SYSTEM_PROMPT, EGRET_USER_PROMPT_TEMPLATE } from './egret'
export { LAYA_SYSTEM_PROMPT, LAYA_USER_PROMPT_TEMPLATE } from './laya'

import { DEFAULT_SYSTEM_PROMPT, DEFAULT_USER_PROMPT_TEMPLATE } from './default'
import { COCOS_SYSTEM_PROMPT, COCOS_USER_PROMPT_TEMPLATE } from './cocos'
import { UNITY_SYSTEM_PROMPT, UNITY_USER_PROMPT_TEMPLATE } from './unity'
import { EGRET_SYSTEM_PROMPT, EGRET_USER_PROMPT_TEMPLATE } from './egret'
import { LAYA_SYSTEM_PROMPT, LAYA_USER_PROMPT_TEMPLATE } from './laya'

/**
 * 游戏引擎类型
 * 注意：与 settingsStore 中的 GameEngine 类型保持一致
 */
export type GameEngine = 'unity' | 'cocos' | 'egret' | 'laya' | 'custom'

/**
 * 引擎提示词配置接口
 */
export interface EnginePromptConfig {
  systemPrompt: string
  userPromptTemplate: string
  /** 是否使用自定义提示词（否则使用默认） */
  useCustom: boolean
}

/**
 * 所有引擎的默认提示词配置
 */
export const ENGINE_PROMPTS: Record<GameEngine, EnginePromptConfig> = {
  unity: {
    systemPrompt: UNITY_SYSTEM_PROMPT,
    userPromptTemplate: UNITY_USER_PROMPT_TEMPLATE,
    useCustom: false,
  },
  cocos: {
    systemPrompt: COCOS_SYSTEM_PROMPT,
    userPromptTemplate: COCOS_USER_PROMPT_TEMPLATE,
    useCustom: false,
  },
  egret: {
    systemPrompt: EGRET_SYSTEM_PROMPT,
    userPromptTemplate: EGRET_USER_PROMPT_TEMPLATE,
    useCustom: false,
  },
  laya: {
    systemPrompt: LAYA_SYSTEM_PROMPT,
    userPromptTemplate: LAYA_USER_PROMPT_TEMPLATE,
    useCustom: false,
  },
  custom: {
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
    userPromptTemplate: DEFAULT_USER_PROMPT_TEMPLATE,
    useCustom: true,
  },
}

/**
 * 获取指定引擎的默认提示词配置
 */
export function getDefaultEnginePrompt(engine: GameEngine): EnginePromptConfig {
  return ENGINE_PROMPTS[engine] || ENGINE_PROMPTS.custom
}
