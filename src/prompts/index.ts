/**
 * 默认提示词配置
 *
 * 单一提示词，不再按引擎区分。用户在设置中可覆盖为自定义版本。
 *
 * 重要：`useCustom: false` 时，运行时永远从代码里的 DEFAULT_* 读，
 * 不读持久化字段 —— 这样代码里更新默认提示词后能立即生效，
 * 不会被 localStorage 里旧版默认值的快照「冻住」。
 */

import { DEFAULT_SYSTEM_PROMPT, DEFAULT_USER_PROMPT_TEMPLATE } from './default'
import {
  DEFAULT_FUNCTIONAL_SPEC_SYSTEM_PROMPT,
  DEFAULT_FUNCTIONAL_SPEC_USER_PROMPT_TEMPLATE,
} from './functionalSpec'

export {
  DEFAULT_SYSTEM_PROMPT,
  DEFAULT_USER_PROMPT_TEMPLATE,
  DEFAULT_FUNCTIONAL_SPEC_SYSTEM_PROMPT,
  DEFAULT_FUNCTIONAL_SPEC_USER_PROMPT_TEMPLATE,
}

export interface PromptConfig {
  /** 自定义系统提示词（仅当 useCustom 为 true 时生效） */
  systemPrompt: string
  /** 自定义用户提示词模板（仅当 useCustom 为 true 时生效） */
  userPromptTemplate: string
  /** 是否使用自定义提示词（否则始终用代码里的 DEFAULT_*） */
  useCustom: boolean
}

/**
 * 返回当前应该真正使用的提示词。
 * useCustom 为 false 时不要读 cfg.systemPrompt / cfg.userPromptTemplate ——
 * 那些字段是 zustand persist 写进 localStorage 的旧默认值快照。
 */
export function getEffectivePrompts(
  cfg: PromptConfig
): { systemPrompt: string; userPromptTemplate: string } {
  if (cfg.useCustom) {
    return {
      systemPrompt: cfg.systemPrompt,
      userPromptTemplate: cfg.userPromptTemplate,
    }
  }
  return {
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
    userPromptTemplate: DEFAULT_USER_PROMPT_TEMPLATE,
  }
}
