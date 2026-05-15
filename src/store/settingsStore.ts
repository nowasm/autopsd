import { create } from 'zustand'
import { persist } from 'zustand/middleware'

// 从独立文件导入提示词配置
import {
  ENGINE_PROMPTS,
  DEFAULT_SYSTEM_PROMPT,
  DEFAULT_USER_PROMPT_TEMPLATE,
  type EnginePromptConfig,
} from '../prompts'

export type AIProvider = 'openai' | 'claude' | 'gemini' | 'glm' | 'doubao' | 'kimi' | 'custom'
export type GameEngine = 'unity' | 'cocos' | 'egret' | 'laya' | 'custom'

// 重新导出提示词配置类型
export type { EnginePromptConfig }

// 每个Provider的独立配置
interface ProviderConfig {
  apiKey: string
  apiEndpoint: string
  model: string
}

// 所有Provider的配置
type ProviderConfigs = Record<AIProvider, ProviderConfig>

interface AIConfig {
  provider: AIProvider
  providerConfigs: ProviderConfigs
}

// 所有引擎的提示词配置
export type EnginePromptConfigs = Record<GameEngine, EnginePromptConfig>

interface SettingsState {
  // AI Configuration
  aiConfig: AIConfig
  
  // Engine Selection
  selectedEngine: GameEngine
  
  // Custom Prompts (legacy, kept for backward compatibility)
  customSystemPrompt: string
  customUserPromptTemplate: string
  
  // 每个引擎独立的提示词配置
  enginePrompts: EnginePromptConfigs
  
  // Export Settings
  defaultExportScale: number
  trimTransparency: boolean
  
  // UI Settings
  showThumbnails: boolean
  autoExpandGroups: boolean
  
  // Actions
  setAIProvider: (provider: AIProvider) => void
  setAPIKey: (key: string) => void
  setAPIEndpoint: (endpoint: string) => void
  setModel: (model: string) => void
  setSelectedEngine: (engine: GameEngine) => void
  setCustomSystemPrompt: (prompt: string) => void
  setCustomUserPromptTemplate: (template: string) => void
  
  // 引擎提示词相关方法
  setEngineSystemPrompt: (engine: GameEngine, prompt: string) => void
  setEngineUserPromptTemplate: (engine: GameEngine, template: string) => void
  setEngineUseCustomPrompt: (engine: GameEngine, useCustom: boolean) => void
  resetEnginePrompt: (engine: GameEngine) => void
  
  setDefaultExportScale: (scale: number) => void
  setTrimTransparency: (trim: boolean) => void
  setShowThumbnails: (show: boolean) => void
  setAutoExpandGroups: (autoExpand: boolean) => void
  resetToDefaults: () => void
}

// =========================================
// 提示词配置已拆分到独立文件
// 详见 src/prompts/ 目录：
//   - default.ts  - 通用默认提示词
//   - cocos.ts    - Cocos Creator 提示词
//   - unity.ts    - Unity UGUI 提示词
//   - egret.ts    - Egret 白鹭引擎提示词
//   - laya.ts     - LayaAir 提示词
// =========================================

// 使用从 prompts 模块导入的配置
export const DEFAULT_ENGINE_PROMPTS: EnginePromptConfigs = ENGINE_PROMPTS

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
  gemini: {
    apiKey: '',
    apiEndpoint: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-3-flash',
  },
  glm: {
    apiKey: '',
    apiEndpoint: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4.6v', // 默认使用视觉模型，支持图片理解
  },
  doubao: {
    apiKey: '',
    apiEndpoint: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-seed-1-8-251228', // 豆包 1.8 多模态模型
  },
  kimi: {
    apiKey: '',
    apiEndpoint: 'https://api.moonshot.cn/v1',
    model: 'kimi-k2.5', // Kimi 2.5 多模态模型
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

const getDefaultState = () => ({
  aiConfig: DEFAULT_AI_CONFIG,
  selectedEngine: 'cocos' as GameEngine,
  customSystemPrompt: DEFAULT_SYSTEM_PROMPT,
  customUserPromptTemplate: DEFAULT_USER_PROMPT_TEMPLATE,
  enginePrompts: { ...DEFAULT_ENGINE_PROMPTS },
  defaultExportScale: 1,
  trimTransparency: true,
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

      setSelectedEngine: (selectedEngine) => set({ selectedEngine }),

      setCustomSystemPrompt: (customSystemPrompt) => set({ customSystemPrompt }),

      setCustomUserPromptTemplate: (customUserPromptTemplate) =>
        set({ customUserPromptTemplate }),

      // 引擎提示词相关方法
      setEngineSystemPrompt: (engine, prompt) =>
        set((state) => ({
          enginePrompts: {
            ...state.enginePrompts,
            [engine]: {
              ...state.enginePrompts[engine],
              systemPrompt: prompt,
              useCustom: true,
            },
          },
        })),

      setEngineUserPromptTemplate: (engine, template) =>
        set((state) => ({
          enginePrompts: {
            ...state.enginePrompts,
            [engine]: {
              ...state.enginePrompts[engine],
              userPromptTemplate: template,
              useCustom: true,
            },
          },
        })),

      setEngineUseCustomPrompt: (engine, useCustom) =>
        set((state) => ({
          enginePrompts: {
            ...state.enginePrompts,
            [engine]: {
              ...state.enginePrompts[engine],
              useCustom,
            },
          },
        })),

      resetEnginePrompt: (engine) =>
        set((state) => ({
          enginePrompts: {
            ...state.enginePrompts,
            [engine]: { ...DEFAULT_ENGINE_PROMPTS[engine] },
          },
        })),

      setDefaultExportScale: (defaultExportScale) => set({ defaultExportScale }),

      setTrimTransparency: (trimTransparency) => set({ trimTransparency }),

      setShowThumbnails: (showThumbnails) => set({ showThumbnails }),

      setAutoExpandGroups: (autoExpandGroups) => set({ autoExpandGroups }),

      resetToDefaults: () => set(getDefaultState()),
    }),
    {
      name: 'autopsd-settings',
      version: 5, // 版本号，用于数据迁移
      migrate: (persistedState: unknown, version: number) => {
        const state = persistedState as Record<string, unknown>
        
        // 从版本1迁移到版本2：将单个apiKey迁移到providerConfigs
        if (version < 2) {
          const oldAiConfig = state.aiConfig as Record<string, unknown> | undefined
          
          if (oldAiConfig && !oldAiConfig.providerConfigs) {
            // 旧数据结构，需要迁移
            const oldApiKey = (oldAiConfig.apiKey as string) || ''
            const oldEndpoint = (oldAiConfig.apiEndpoint as string) || ''
            const oldModel = (oldAiConfig.model as string) || ''
            const oldProvider = (oldAiConfig.provider as AIProvider) || 'openai'
            
            // 创建新的providerConfigs，将旧数据迁移到对应的provider
            const newProviderConfigs = { ...DEFAULT_PROVIDER_CONFIGS }
            newProviderConfigs[oldProvider] = {
              apiKey: oldApiKey,
              apiEndpoint: oldEndpoint || DEFAULT_PROVIDER_CONFIGS[oldProvider].apiEndpoint,
              model: oldModel || DEFAULT_PROVIDER_CONFIGS[oldProvider].model,
            }
            
            state.aiConfig = {
              provider: oldProvider,
              providerConfigs: newProviderConfigs,
            }
          }
        }
        
        // 从版本2迁移到版本3：添加每个引擎独立的提示词配置
        if (version < 3) {
          if (!state.enginePrompts) {
            state.enginePrompts = { ...DEFAULT_ENGINE_PROMPTS }
          }
        }
        
        // 从版本3迁移到版本4：确保 providerConfigs 包含所有 provider（包括新增的 doubao）
        if (version < 4) {
          const aiConfig = state.aiConfig as Record<string, unknown> | undefined
          if (aiConfig && aiConfig.providerConfigs) {
            const existingConfigs = aiConfig.providerConfigs as Record<string, unknown>
            // 合并默认配置，确保新增的 provider 有配置
            const mergedConfigs = { ...DEFAULT_PROVIDER_CONFIGS }
            for (const key of Object.keys(existingConfigs)) {
              if (existingConfigs[key]) {
                mergedConfigs[key as AIProvider] = existingConfigs[key] as typeof mergedConfigs[AIProvider]
              }
            }
            aiConfig.providerConfigs = mergedConfigs
          }
        }
        
        // 从版本4迁移到版本5：确保 providerConfigs 包含 Kimi provider
        if (version < 5) {
          const aiConfig = state.aiConfig as Record<string, unknown> | undefined
          if (aiConfig && aiConfig.providerConfigs) {
            const existingConfigs = aiConfig.providerConfigs as Record<string, unknown>
            // 合并默认配置，确保新增的 Kimi provider 有配置
            const mergedConfigs = { ...DEFAULT_PROVIDER_CONFIGS }
            for (const key of Object.keys(existingConfigs)) {
              if (existingConfigs[key]) {
                mergedConfigs[key as AIProvider] = existingConfigs[key] as typeof mergedConfigs[AIProvider]
              }
            }
            aiConfig.providerConfigs = mergedConfigs
          }
        }
        
        return state
      },
    }
  )
)

export const ENGINE_DISPLAY_NAMES: Record<GameEngine, string> = {
  unity: 'Unity (UGUI/FairyGUI)',
  cocos: 'Cocos Creator',
  egret: 'Egret / 白鹭引擎',
  laya: 'LayaAir',
  custom: '自定义',
}

export const AI_PROVIDER_NAMES: Record<AIProvider, string> = {
  openai: 'OpenAI',
  claude: 'Claude (Anthropic)',
  gemini: 'Gemini (Google)',
  glm: 'GLM (智谱AI)',
  doubao: '豆包 (火山方舟)',
  kimi: 'Kimi (月之暗面)',
  custom: '自定义接口',
}

export const DEFAULT_MODELS: Record<AIProvider, string[]> = {
  openai: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'gpt-3.5-turbo'],
  claude: ['claude-sonnet-4-20250514', 'claude-3-5-sonnet-20241022', 'claude-3-opus-20240229', 'claude-3-haiku-20240307'],
  gemini: ['gemini-3-flash', 'gemini-3-pro-preview', 'gemini-3-pro-deepthink', 'gemini-2.5-flash', 'gemini-2.5-pro'],
  // GLM-4.6V 系列支持多模态图片理解，参考: https://docs.bigmodel.cn/cn/guide/models/vlm/glm-4.6v
  glm: ['glm-4.6v', 'glm-4.6v-flashx', 'glm-4.6v-flash', 'glm-4.7', 'glm-4.6', 'glm-4.5-air', 'glm-4-flash'],
  // 豆包模型，参考: https://www.volcengine.com/docs/82379/1399008
  doubao: ['doubao-seed-1-8-251228', 'doubao-1-5-vision-pro-32k-250115', 'doubao-1-5-vision-pro-250328'],
  // Kimi 模型，参考: https://platform.moonshot.cn/docs/intro
  kimi: ['kimi-k2.5', 'kimi-k1.6', 'kimi-k2.6'],
  custom: [],
}

// 辅助函数：获取当前Provider的配置
export function getCurrentProviderConfig(state: { aiConfig: AIConfig }): ProviderConfig {
  const { provider, providerConfigs } = state.aiConfig
  
  // 获取默认配置作为 fallback
  const defaultConfig = DEFAULT_PROVIDER_CONFIGS[provider] || DEFAULT_PROVIDER_CONFIGS.openai
  
  // 容错处理：如果providerConfigs不存在或当前provider的配置不存在，返回默认配置
  if (!providerConfigs || !providerConfigs[provider]) {
    return defaultConfig
  }
  
  const config = providerConfigs[provider]
  
  // 确保所有必需字段都存在，如果缺失则使用默认值
  return {
    apiKey: config.apiKey || '',
    apiEndpoint: config.apiEndpoint || defaultConfig.apiEndpoint,
    model: config.model || defaultConfig.model,
  }
}

// 辅助选择器：获取当前API Key
export const useCurrentApiKey = () => 
  useSettingsStore((state) => getCurrentProviderConfig(state).apiKey)

// 辅助选择器：获取当前API Endpoint
export const useCurrentApiEndpoint = () => 
  useSettingsStore((state) => getCurrentProviderConfig(state).apiEndpoint)

// 辅助选择器：获取当前Model
export const useCurrentModel = () => 
  useSettingsStore((state) => getCurrentProviderConfig(state).model)

// 辅助函数：获取指定引擎的提示词配置
export function getEnginePromptConfig(
  state: { enginePrompts?: EnginePromptConfigs },
  engine: GameEngine
): EnginePromptConfig {
  // 容错处理：如果 enginePrompts 不存在或当前引擎的配置不存在，返回默认配置
  if (!state.enginePrompts || !state.enginePrompts[engine]) {
    return DEFAULT_ENGINE_PROMPTS[engine] || DEFAULT_ENGINE_PROMPTS.custom
  }
  return state.enginePrompts[engine]
}

// 辅助选择器：获取当前引擎的提示词配置
export const useCurrentEnginePrompt = () =>
  useSettingsStore((state) => getEnginePromptConfig(state, state.selectedEngine))
