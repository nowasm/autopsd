import { useState } from 'react'
import { X, Key, Brain, FileOutput, Eye, RotateCcw, Save, Loader2 } from 'lucide-react'
import {
  useSettingsStore,
  AI_PROVIDER_NAMES,
  DEFAULT_MODELS,
  ENGINE_DISPLAY_NAMES,
  DEFAULT_ENGINE_PROMPTS,
  getCurrentProviderConfig,
  getEnginePromptConfig,
  type AIProvider,
  type GameEngine,
} from '../../store/settingsStore'
import { useAIStore } from '../../store/aiStore'
import { PromptEditor } from './PromptEditor'

interface SettingsModalProps {
  isOpen: boolean
  onClose: () => void
}

type TabId = 'ai' | 'prompts' | 'export' | 'ui'

// 获取引擎列表（不包括 custom）
const ENGINE_OPTIONS: GameEngine[] = ['unity', 'cocos', 'egret', 'laya', 'custom']

// 遮蔽 API Key，显示前5位和后5位
function maskApiKey(apiKey: string): string {
  if (!apiKey || apiKey.length <= 10) {
    return apiKey
  }
  const prefix = apiKey.slice(0, 5)
  const suffix = apiKey.slice(-5)
  const maskedLength = apiKey.length - 10
  return `${prefix}${'*'.repeat(Math.min(maskedLength, 20))}${suffix}`
}

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<TabId>('ai')
  const [isEditingApiKey, setIsEditingApiKey] = useState(false)
  const [selectedPromptEngine, setSelectedPromptEngine] = useState<GameEngine>('cocos')

  const {
    aiConfig,
    setAIProvider,
    setAPIKey,
    setAPIEndpoint,
    setModel,
    enginePrompts,
    setEngineSystemPrompt,
    setEngineUserPromptTemplate,
    resetEnginePrompt,
    defaultExportScale,
    trimTransparency,
    setDefaultExportScale,
    setTrimTransparency,
    showThumbnails,
    autoExpandGroups,
    setShowThumbnails,
    setAutoExpandGroups,
    resetToDefaults,
  } = useSettingsStore()

  const isAnalyzing = useAIStore((state) => state.isAnalyzing)
  
  // 获取当前Provider的配置
  const currentConfig = getCurrentProviderConfig({ aiConfig })
  
  // 获取当前选中引擎的提示词配置
  const currentEnginePrompt = getEnginePromptConfig({ enginePrompts }, selectedPromptEngine)
  const defaultEnginePrompt = DEFAULT_ENGINE_PROMPTS[selectedPromptEngine]

  if (!isOpen) return null

  const handleProviderChange = (provider: AIProvider) => {
    setAIProvider(provider)
    // 每个Provider有独立配置，切换时不需要重置
  }

  const tabs = [
    { id: 'ai' as const, label: 'AI 配置', icon: Brain },
    { id: 'prompts' as const, label: '提示词', icon: FileOutput },
    { id: 'export' as const, label: '导出', icon: Save },
    { id: 'ui' as const, label: '界面', icon: Eye },
  ]

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-2xl max-h-[80vh] bg-canvas-900 border border-canvas-700/50 rounded-xl shadow-2xl flex flex-col overflow-hidden animate-slide-up">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-canvas-700/50">
          <h2 className="text-lg font-semibold text-canvas-100">设置</h2>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-canvas-700/50 rounded-lg text-canvas-400 hover:text-canvas-200 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex flex-1 min-h-0">
          {/* Sidebar */}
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

          {/* Panel */}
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
                    onChange={(e) =>
                      handleProviderChange(e.target.value as AIProvider)
                    }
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

                <div>
                  <label className="block text-sm font-medium text-canvas-200 mb-2">
                    API 端点
                  </label>
                  <input
                    type="text"
                    value={currentConfig.apiEndpoint}
                    onChange={(e) => setAPIEndpoint(e.target.value)}
                    placeholder="https://api.openai.com/v1"
                    disabled={isAnalyzing}
                    className="w-full px-3 py-2 bg-canvas-800/50 border border-canvas-700/50 rounded-lg text-canvas-200 font-mono text-sm placeholder:text-canvas-600 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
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
                {/* 引擎选择器 */}
                <div>
                  <label className="block text-sm font-medium text-canvas-200 mb-2">
                    选择引擎（每个引擎独立的提示词配置）
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {ENGINE_OPTIONS.map((engine) => (
                      <button
                        key={engine}
                        onClick={() => setSelectedPromptEngine(engine)}
                        className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${
                          selectedPromptEngine === engine
                            ? 'bg-accent-500 text-white'
                            : 'bg-canvas-700/50 text-canvas-300 hover:bg-canvas-600/50'
                        }`}
                      >
                        {ENGINE_DISPLAY_NAMES[engine]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 当前引擎的提示词编辑器 */}
                <div className="p-3 bg-canvas-800/30 rounded-lg border border-canvas-700/30">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm font-medium text-accent-400">
                      {ENGINE_DISPLAY_NAMES[selectedPromptEngine]} 提示词配置
                    </span>
                    {currentEnginePrompt.useCustom && (
                      <span className="px-2 py-0.5 text-xs bg-amber-500/20 text-amber-400 rounded">
                        已自定义
                      </span>
                    )}
                  </div>
                  
                  <PromptEditor
                    label="系统提示词"
                    value={currentEnginePrompt.systemPrompt}
                    onChange={(prompt) => setEngineSystemPrompt(selectedPromptEngine, prompt)}
                    onReset={() => resetEnginePrompt(selectedPromptEngine)}
                    help={`定义 AI 在处理 ${ENGINE_DISPLAY_NAMES[selectedPromptEngine]} 项目时的角色和行为规范`}
                    isModified={currentEnginePrompt.systemPrompt !== defaultEnginePrompt.systemPrompt}
                  />
                  
                  <div className="mt-4">
                    <PromptEditor
                      label="用户提示词模板"
                      value={currentEnginePrompt.userPromptTemplate}
                      onChange={(template) => setEngineUserPromptTemplate(selectedPromptEngine, template)}
                      onReset={() => resetEnginePrompt(selectedPromptEngine)}
                      help="每次分析时发送给 AI 的具体请求模板"
                      isModified={currentEnginePrompt.userPromptTemplate !== defaultEnginePrompt.userPromptTemplate}
                    />
                  </div>
                </div>
                
                {/* 提示信息 */}
                <div className="text-xs text-canvas-500 bg-canvas-800/20 p-3 rounded-lg">
                  <p className="mb-1">💡 <strong>提示：</strong></p>
                  <ul className="list-disc list-inside space-y-1">
                    <li>每个游戏引擎有独立的提示词配置</li>
                    <li>修改后会自动标记为"已自定义"</li>
                    <li>点击"重置"可恢复为默认提示词</li>
                  </ul>
                </div>
              </div>
            )}

            {/* Export */}
            {activeTab === 'export' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-canvas-200 mb-2">
                    默认导出缩放
                  </label>
                  <div className="flex items-center gap-4">
                    <input
                      type="range"
                      min="0.25"
                      max="2"
                      step="0.25"
                      value={defaultExportScale}
                      onChange={(e) =>
                        setDefaultExportScale(parseFloat(e.target.value))
                      }
                      className="flex-1"
                    />
                    <span className="text-sm text-canvas-300 w-16 text-right">
                      {defaultExportScale * 100}%
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-sm font-medium text-canvas-200">
                      裁剪透明像素
                    </span>
                    <p className="text-xs text-canvas-500">
                      导出 PNG 时自动去除多余的透明区域
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={trimTransparency}
                      onChange={(e) => setTrimTransparency(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-canvas-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-accent-500"></div>
                  </label>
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

        {/* Footer */}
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
