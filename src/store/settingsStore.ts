import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import {
  DEFAULT_SYSTEM_PROMPT,
  DEFAULT_USER_PROMPT_TEMPLATE,
  type PromptConfig,
} from '../prompts'

export type AIProvider = 'openai' | 'claude' | 'claude-cli' | 'gemini' | 'glm' | 'doubao' | 'kimi' | 'custom'

export type { PromptConfig }

interface ProviderConfig {
  apiKey: string
  apiEndpoint: string
  model: string
}

type ProviderConfigs = Record<AIProvider, ProviderConfig>

interface AIConfig {
  provider: AIProvider
  providerConfigs: ProviderConfigs
}

interface SettingsState {
  // AI Configuration
  aiConfig: AIConfig

  // 单一提示词配置（无引擎概念）
  promptConfig: PromptConfig

  // UI Settings
  showThumbnails: boolean
  autoExpandGroups: boolean

  // Actions
  setAIProvider: (provider: AIProvider) => void
  setAPIKey: (key: string) => void
  setAPIEndpoint: (endpoint: string) => void
  setModel: (model: string) => void

  setSystemPrompt: (prompt: string) => void
  setUserPromptTemplate: (template: string) => void
  setUseCustomPrompt: (useCustom: boolean) => void
  resetPrompt: () => void

  setShowThumbnails: (show: boolean) => void
  setAutoExpandGroups: (autoExpand: boolean) => void
  resetToDefaults: () => void
}

const DEFAULT_PROVIDER_CONFIGS: ProviderConfigs = {
  openai: {
    apiKey: '',
    apiEndpoint: 'https://api.openai.com/v1',
    model: 'gpt-4o',
  },
  claude: {
    apiKey: '',
    apiEndpoint: 'https://api.anthropic.com/v1',
    model: 'claude-sonnet-4-20250514',
  },
  'claude-cli': {
    apiKey: '',
    apiEndpoint: 'claude',
    model: 'sonnet',
  },
  gemini: {
    apiKey: '',
    apiEndpoint: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-3-flash',
  },
  glm: {
    apiKey: '',
    apiEndpoint: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4.6v',
  },
  doubao: {
    apiKey: '',
    apiEndpoint: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-seed-1-8-251228',
  },
  kimi: {
    apiKey: '',
    apiEndpoint: 'https://api.moonshot.cn/v1',
    model: 'kimi-k2.5',
  },
  custom: {
    apiKey: '',
    apiEndpoint: '',
    model: '',
  },
}

const DEFAULT_AI_CONFIG: AIConfig = {
  provider: 'openai',
  providerConfigs: DEFAULT_PROVIDER_CONFIGS,
}

const DEFAULT_PROMPT_CONFIG: PromptConfig = {
  systemPrompt: DEFAULT_SYSTEM_PROMPT,
  userPromptTemplate: DEFAULT_USER_PROMPT_TEMPLATE,
  useCustom: false,
}

const getDefaultState = () => ({
  aiConfig: DEFAULT_AI_CONFIG,
  promptConfig: { ...DEFAULT_PROMPT_CONFIG },
  showThumbnails: true,
  autoExpandGroups: true,
})

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...getDefaultState(),

      setAIProvider: (provider) =>
        set((state) => ({
          aiConfig: { ...state.aiConfig, provider },
        })),

      setAPIKey: (apiKey) =>
        set((state) => ({
          aiConfig: {
            ...state.aiConfig,
            providerConfigs: {
              ...state.aiConfig.providerConfigs,
              [state.aiConfig.provider]: {
                ...state.aiConfig.providerConfigs[state.aiConfig.provider],
                apiKey,
              },
            },
          },
        })),

      setAPIEndpoint: (apiEndpoint) =>
        set((state) => ({
          aiConfig: {
            ...state.aiConfig,
            providerConfigs: {
              ...state.aiConfig.providerConfigs,
              [state.aiConfig.provider]: {
                ...state.aiConfig.providerConfigs[state.aiConfig.provider],
                apiEndpoint,
              },
            },
          },
        })),

      setModel: (model) =>
        set((state) => ({
          aiConfig: {
            ...state.aiConfig,
            providerConfigs: {
              ...state.aiConfig.providerConfigs,
              [state.aiConfig.provider]: {
                ...state.aiConfig.providerConfigs[state.aiConfig.provider],
                model,
              },
            },
          },
        })),

      setSystemPrompt: (prompt) =>
        set((state) => ({
          promptConfig: { ...state.promptConfig, systemPrompt: prompt, useCustom: true },
        })),

      setUserPromptTemplate: (template) =>
        set((state) => ({
          promptConfig: { ...state.promptConfig, userPromptTemplate: template, useCustom: true },
        })),

      setUseCustomPrompt: (useCustom) =>
        set((state) => ({
          promptConfig: { ...state.promptConfig, useCustom },
        })),

      resetPrompt: () => set({ promptConfig: { ...DEFAULT_PROMPT_CONFIG } }),

      setShowThumbnails: (showThumbnails) => set({ showThumbnails }),
      setAutoExpandGroups: (autoExpandGroups) => set({ autoExpandGroups }),

      resetToDefaults: () => set(getDefaultState()),
    }),
    {
      name: 'autopsd-settings',
      version: 7, // 7: 去除引擎概念，提示词合并为单一配置
      migrate: (persistedState: unknown, _version: number) => {
        const state = persistedState as Record<string, unknown>

        // 重置一切引擎/导出相关旧字段，统一回到新结构
        // 旧版本的 aiConfig.providerConfigs 仍然兼容
        const aiConfig = state.aiConfig as Record<string, unknown> | undefined
        if (aiConfig && aiConfig.providerConfigs) {
          const existingConfigs = aiConfig.providerConfigs as Record<string, unknown>
          const mergedConfigs = { ...DEFAULT_PROVIDER_CONFIGS }
          for (const key of Object.keys(existingConfigs)) {
            if (existingConfigs[key] && key in mergedConfigs) {
              mergedConfigs[key as AIProvider] = existingConfigs[key] as typeof mergedConfigs[AIProvider]
            }
          }
          aiConfig.providerConfigs = mergedConfigs
        }

        // 旧的 customSystemPrompt / customUserPromptTemplate / enginePrompts / selectedEngine 都丢弃，
        // 用户的引擎专属定制无法可靠迁移到单一配置，统一回到默认。
        delete state.customSystemPrompt
        delete state.customUserPromptTemplate
        delete state.enginePrompts
        delete state.selectedEngine
        delete state.defaultExportScale
        delete state.trimTransparency
        state.promptConfig = { ...DEFAULT_PROMPT_CONFIG }

        return state
      },
    }
  )
)

export const AI_PROVIDER_NAMES: Record<AIProvider, string> = {
  openai: 'OpenAI',
  claude: 'Claude (Anthropic)',
  'claude-cli': 'Claude CLI (本地命令行)',
  gemini: 'Gemini (Google)',
  glm: 'GLM (智谱AI)',
  doubao: '豆包 (火山方舟)',
  kimi: 'Kimi (月之暗面)',
  custom: '自定义接口',
}

export const DEFAULT_MODELS: Record<AIProvider, string[]> = {
  openai: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'gpt-3.5-turbo'],
  claude: ['claude-sonnet-4-20250514', 'claude-3-5-sonnet-20241022', 'claude-3-opus-20240229', 'claude-3-haiku-20240307'],
  'claude-cli': ['sonnet', 'opus', 'haiku', 'claude-sonnet-4-6', 'claude-opus-4-7'],
  gemini: ['gemini-3-flash', 'gemini-3-pro-preview', 'gemini-3-pro-deepthink', 'gemini-2.5-flash', 'gemini-2.5-pro'],
  glm: ['glm-4.6v', 'glm-4.6v-flashx', 'glm-4.6v-flash', 'glm-4.7', 'glm-4.6', 'glm-4.5-air', 'glm-4-flash'],
  doubao: ['doubao-seed-1-8-251228', 'doubao-1-5-vision-pro-32k-250115', 'doubao-1-5-vision-pro-250328'],
  kimi: ['kimi-k2.5', 'kimi-k1.6', 'kimi-k2.6'],
  custom: [],
}

export function getCurrentProviderConfig(state: { aiConfig: AIConfig }): ProviderConfig {
  const { provider, providerConfigs } = state.aiConfig

  const defaultConfig = DEFAULT_PROVIDER_CONFIGS[provider] || DEFAULT_PROVIDER_CONFIGS.openai

  if (!providerConfigs || !providerConfigs[provider]) {
    return defaultConfig
  }

  const config = providerConfigs[provider]

  return {
    apiKey: config.apiKey || '',
    apiEndpoint: config.apiEndpoint || defaultConfig.apiEndpoint,
    model: config.model || defaultConfig.model,
  }
}

export const useCurrentApiKey = () =>
  useSettingsStore((state) => getCurrentProviderConfig(state).apiKey)

export const useCurrentApiEndpoint = () =>
  useSettingsStore((state) => getCurrentProviderConfig(state).apiEndpoint)

export const useCurrentModel = () =>
  useSettingsStore((state) => getCurrentProviderConfig(state).model)

export const useCurrentPromptConfig = () =>
  useSettingsStore((state) => state.promptConfig)
