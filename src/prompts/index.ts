/**
 * 默认提示词配置
 *
 * 单一提示词，不再按引擎区分。用户在设置中可覆盖为自定义版本。
 */

export { DEFAULT_SYSTEM_PROMPT, DEFAULT_USER_PROMPT_TEMPLATE } from './default'

export interface PromptConfig {
  systemPrompt: string
  userPromptTemplate: string
  /** 是否使用自定义提示词（否则使用默认） */
  useCustom: boolean
}
