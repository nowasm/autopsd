import { useState } from 'react'
import { X, Key, Brain, FileOutput, Eye, RotateCcw, Loader2 } from 'lucide-react'
import {
  useSettingsStore,
  AI_PROVIDER_NAMES,
  DEFAULT_MODELS,
  getCurrentProviderConfig,
  type AIProvider,
} from '../../store/settingsStore'
import { DEFAULT_SYSTEM_PROMPT, DEFAULT_USER_PROMPT_TEMPLATE } from '../../prompts'
import { useAIStore } from '../../store/aiStore'
import { PromptEditor } from './PromptEditor'

interface SettingsModalProps {
  isOpen: boolean
  onClose: () => void
}

type TabId = 'ai' | 'prompts' | 'ui'

function maskApiKey(apiKey: string): string {
  if (!apiKey || apiKey.length <= 10) return apiKey
  const prefix = apiKey.slice(0, 5)
  const suffix = apiKey.slice(-5)
  const maskedLength = apiKey.length - 10
  return `${prefix}${'*'.repeat(Math.min(maskedLength, 20))}${suffix}`
}

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<TabId>('ai')
  const [isEditingApiKey, setIsEditingApiKey] = useState(false)

  const {
    aiConfig,
    setAIProvider,
    setAPIKey,
    setAPIEndpoint,
    setModel,
    promptConfig,
    setSystemPrompt,
    setUserPromptTemplate,
    resetPrompt,
    showThumbnails,
    autoExpandGroups,
    setShowThumbnails,
    setAutoExpandGroups,
    resetToDefaults,
  } = useSettingsStore()

  const isAnalyzing = useAIStore((state) => state.isAnalyzing)

  const currentConfig = getCurrentProviderConfig({ aiConfig })
  const isLocalCli = aiConfig.provider === 'claude-cli'

  if (!isOpen) return null

  const handleProviderChange = (provider: AIProvider) => {
    setAIProvider(provider)
  }

  const tabs = [
    { id: 'ai' as const, label: 'AI 配置', icon: Brain },
    { id: 'prompts' as const, label: '提示词', icon: FileOutput },
    { id: 'ui' as const, label: '界面', icon: Eye },
  ]

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      <div className="relative w-full max-w-2xl max-h-[80vh] bg-canvas-900 border border-canvas-700/50 rounded-xl shadow-2xl flex flex-col overflow-hidden animate-slide-up">
        <div className="flex items-center justify-between p-4 border-b border-canvas-700/50">
          <h2 className="text-lg font-semibold text-canvas-100">设置</h2>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-canvas-700/50 rounded-lg text-canvas-400 hover:text-canvas-200 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-1 min-h-0">
          <div className="w-40 flex-shrink-0 border-r border-canvas-700/50 p-2">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                  activeTab === tab.id
                    ? 'bg-accent-500/20 text-accent-400'
                    : 'text-canvas-400 hover:bg-canvas-700/30 hover:text-canvas-200'
                }`}
              >
                <tab.icon className="w-4 h-4" />
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex-1 p-4 overflow-y-auto">
            {/* AI Config */}
            {activeTab === 'ai' && (
              <div className="space-y-4">
                {isAnalyzing && (
                  <div className="flex items-center gap-2 p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-400 text-sm">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>AI 分析进行中，部分设置暂时无法修改</span>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-canvas-200 mb-2">
                    AI 服务提供商
                  </label>
                  <select
                    value={aiConfig.provider}
                    onChange={(e) => handleProviderChange(e.target.value as AIProvider)}
                    disabled={isAnalyzing}
                    className="w-full px-3 py-2 bg-canvas-800/50 border border-canvas-700/50 rounded-lg text-canvas-200 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {Object.entries(AI_PROVIDER_NAMES).map(([key, name]) => (
                      <option key={key} value={key}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>

                {!isLocalCli && (
                  <div>
                    <label className="block text-sm font-medium text-canvas-200 mb-2">
                      <div className="flex items-center gap-2">
                        <Key className="w-4 h-4" />
                        API Key
                      </div>
                    </label>
                    <input
                      type="text"
                      value={isEditingApiKey ? currentConfig.apiKey : maskApiKey(currentConfig.apiKey)}
                      onChange={(e) => setAPIKey(e.target.value)}
                      onFocus={() => setIsEditingApiKey(true)}
                      onBlur={() => setIsEditingApiKey(false)}
                      placeholder="sk-..."
                      disabled={isAnalyzing}
                      className="w-full px-3 py-2 bg-canvas-800/50 border border-canvas-700/50 rounded-lg text-canvas-200 font-mono text-sm placeholder:text-canvas-600 disabled:opacity-50 disabled:cursor-not-allowed"
                    />
                    <p className="mt-1 text-xs text-canvas-500">
                      API Key 仅存储在本地浏览器中，不会上传到任何服务器
                    </p>
                  </div>
                )}

                {isLocalCli && (
                  <div className="p-3 bg-cyber-500/10 border border-cyber-500/30 rounded-lg text-xs text-cyber-300 space-y-1">
                    <p>📟 <strong>本地 Claude CLI 模式</strong></p>
                    <p>不需要 API Key。请求会通过 Vite 开发服务器中间件 <code className="px-1 bg-canvas-800/60 rounded">/api/claude-cli</code> 调用本机的 <code className="px-1 bg-canvas-800/60 rounded">claude</code> 命令行。</p>
                    <p>前提：本机已安装并登录 Claude Code CLI（终端执行 <code className="px-1 bg-canvas-800/60 rounded">claude</code> 可正常进入会话）。</p>
                    <p className="text-amber-400/80">⚠️ 仅在 <code className="px-1 bg-canvas-800/60 rounded">npm run dev</code> 下可用，静态部署版本无此功能。</p>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-canvas-200 mb-2">
                    {isLocalCli ? 'CLI 可执行文件路径' : 'API 端点'}
                  </label>
                  <input
                    type="text"
                    value={currentConfig.apiEndpoint}
                    onChange={(e) => setAPIEndpoint(e.target.value)}
                    placeholder={isLocalCli ? 'claude' : 'https://api.openai.com/v1'}
                    disabled={isAnalyzing}
                    className="w-full px-3 py-2 bg-canvas-800/50 border border-canvas-700/50 rounded-lg text-canvas-200 font-mono text-sm placeholder:text-canvas-600 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                  {isLocalCli && (
                    <p className="mt-1 text-xs text-canvas-500">
                      留空或填 <code className="px-1 bg-canvas-800/60 rounded">claude</code> 即可。如需指定绝对路径（例如 <code className="px-1 bg-canvas-800/60 rounded">C:\Users\you\AppData\Roaming\npm\claude.cmd</code>），请填写完整路径。
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-canvas-200 mb-2">
                    模型
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={currentConfig.model}
                      onChange={(e) => setModel(e.target.value)}
                      disabled={isAnalyzing}
                      className="flex-1 px-3 py-2 bg-canvas-800/50 border border-canvas-700/50 rounded-lg text-canvas-200 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {DEFAULT_MODELS[aiConfig.provider].map((model) => (
                        <option key={model} value={model}>
                          {model}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={currentConfig.model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder="或输入自定义模型"
                      disabled={isAnalyzing}
                      className="flex-1 px-3 py-2 bg-canvas-800/50 border border-canvas-700/50 rounded-lg text-canvas-200 text-sm placeholder:text-canvas-600 disabled:opacity-50 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Prompts */}
            {activeTab === 'prompts' && (
              <div className="space-y-6">
                <div className="p-3 bg-canvas-800/30 rounded-lg border border-canvas-700/30">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm font-medium text-accent-400">提示词配置</span>
                    {promptConfig.useCustom && (
                      <span className="px-2 py-0.5 text-xs bg-amber-500/20 text-amber-400 rounded">
                        已自定义
                      </span>
                    )}
                  </div>

                  {/* useCustom: false 时显示代码里的最新 DEFAULT；不直接读 promptConfig.systemPrompt，
                      避免被 localStorage 里旧版默认值的快照「冻住」。 */}
                  <PromptEditor
                    label="系统提示词"
                    value={
                      promptConfig.useCustom
                        ? promptConfig.systemPrompt
                        : DEFAULT_SYSTEM_PROMPT
                    }
                    onChange={(prompt) => setSystemPrompt(prompt)}
                    onReset={() => resetPrompt()}
                    help="定义 AI 的角色与行为规范"
                    isModified={
                      promptConfig.useCustom &&
                      promptConfig.systemPrompt !== DEFAULT_SYSTEM_PROMPT
                    }
                  />

                  <div className="mt-4">
                    <PromptEditor
                      label="用户提示词模板"
                      value={
                        promptConfig.useCustom
                          ? promptConfig.userPromptTemplate
                          : DEFAULT_USER_PROMPT_TEMPLATE
                      }
                      onChange={(template) => setUserPromptTemplate(template)}
                      onReset={() => resetPrompt()}
                      help="每次分析时发送给 AI 的具体请求模板"
                      isModified={
                        promptConfig.useCustom &&
                        promptConfig.userPromptTemplate !==
                          DEFAULT_USER_PROMPT_TEMPLATE
                      }
                    />
                  </div>
                </div>

                <div className="text-xs text-canvas-500 bg-canvas-800/20 p-3 rounded-lg">
                  <p className="mb-1">💡 <strong>提示：</strong></p>
                  <ul className="list-disc list-inside space-y-1">
                    <li>修改后会自动标记为"已自定义"</li>
                    <li>点击"重置"可恢复为默认提示词</li>
                  </ul>
                </div>
              </div>
            )}

            {/* UI */}
            {activeTab === 'ui' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-sm font-medium text-canvas-200">
                      显示图层缩略图
                    </span>
                    <p className="text-xs text-canvas-500">
                      在图层列表中显示每个图层的小预览图
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showThumbnails}
                      onChange={(e) => setShowThumbnails(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-canvas-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-accent-500"></div>
                  </label>
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-sm font-medium text-canvas-200">
                      自动展开图层组
                    </span>
                    <p className="text-xs text-canvas-500">
                      加载 PSD 时自动展开所有图层组
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoExpandGroups}
                      onChange={(e) => setAutoExpandGroups(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-canvas-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-accent-500"></div>
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between p-4 border-t border-canvas-700/50">
          <button
            onClick={resetToDefaults}
            className="flex items-center gap-2 px-3 py-2 text-sm text-canvas-400 hover:text-canvas-200 hover:bg-canvas-700/30 rounded-lg transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            重置所有设置
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-accent-500 hover:bg-accent-400 text-white rounded-lg text-sm font-medium transition-colors"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  )
}
