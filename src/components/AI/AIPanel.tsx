import { useState } from 'react'
import { Sparkles, Send, Loader2, AlertCircle, RefreshCw, Code, Bug, GitCompare } from 'lucide-react'
import { useAIStore } from '../../store/aiStore'
import { usePsdStore } from '../../store/psdStore'
import { useSettingsStore, getCurrentProviderConfig } from '../../store/settingsStore'
import { SuggestionList } from './SuggestionList'
import { DebugPanel } from './DebugPanel'
import { DiffModal } from './DiffModal'
import { getAdapter } from '../../core/ai/bridge'
import { buildPrompts } from '../../core/ai/prompts'
import { applySuggestion, resolveSuggestionTargets } from '../../core/transform/operations'

export function AIPanel() {
  const [showRawResponse, setShowRawResponse] = useState(false)
  const [diffModalOpen, setDiffModalOpen] = useState(false)

  const document = usePsdStore((state) => state.document)
  const updateLayers = usePsdStore((state) => state.updateLayers)

  const {
    isAnalyzing,
    suggestions,
    analysisError,
    rawResponse,
    debugPanelOpen,
    setAnalyzing,
    setSuggestions,
    setAnalysisError,
    applySuggestion: markApplied,
    ignoreSuggestion,
    clearSuggestions,
    setRawResponse,
    setDebugPanelOpen,
    addDebugLog,
  } = useAIStore()

  const {
    aiConfig,
    promptConfig,
  } = useSettingsStore()

  // 获取当前Provider的配置
  const currentConfig = getCurrentProviderConfig({ aiConfig })

  const handleAnalyze = async () => {
    if (!document) return

    // claude-cli 走本地命令行，无需 API Key
    if (aiConfig.provider !== 'claude-cli' && !currentConfig.apiKey) {
      setAnalysisError('请先在设置中配置 API Key')
      return
    }

    setAnalyzing(true)
    clearSuggestions()

    try {
      const adapter = getAdapter(aiConfig.provider)

      const { systemPrompt, userPrompt } = buildPrompts(promptConfig, document)

      // 取一张反映当前编辑状态的合成图（PSD 自带合成图可能为全黑 / 空，
      // 而当前图层树重渲出来的图永远是最新且非空的）
      let imageUrl: string | undefined
      const { getDocumentCompositeForAI } = await import('../../core/psd/parser')
      const composite = getDocumentCompositeForAI(document)
      if (composite) {
        try {
          const { generateThumbnail } = await import('../../core/ai/prompts')
          imageUrl = await generateThumbnail(composite, 1024, 1024, 0.85)
        } catch (error) {
          console.warn('Failed to generate thumbnail, proceeding without image:', error)
        }
      }

      // 记录系统提示词
      addDebugLog({
        type: 'info',
        title: 'System Prompt',
        content: systemPrompt,
        metadata: {
          provider: aiConfig.provider,
          model: currentConfig.model,
          useCustomPrompt: promptConfig.useCustom,
        },
      })

      // 记录用户提示词
      addDebugLog({
        type: 'request',
        title: 'User Prompt',
        content: userPrompt,
        metadata: {
          hasImage: !!imageUrl,
          endpoint: currentConfig.apiEndpoint,
        },
      })

      const response = await adapter.sendRequest(
        { systemPrompt, userPrompt, imageUrl },
        currentConfig.apiKey,
        currentConfig.apiEndpoint,
        currentConfig.model
      )

      // 记录响应
      addDebugLog({
        type: 'response',
        title: 'AI Response',
        content: response.rawContent,
        metadata: {
          suggestionsCount: response.suggestions.length,
          summary: response.summary,
        },
      })

      // 立即把 AI 返回的 target/路径解析成稳定的图层 id —— 此时图层树
      // 尚未被任何建议修改，解析结果在后续应用中始终有效。
      const resolvedSuggestions = resolveSuggestionTargets(
        response.suggestions,
        document.layers
      )

      setRawResponse(response.rawContent)
      setSuggestions(resolvedSuggestions)
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '分析失败，请检查API配置'
      
      // 记录错误
      addDebugLog({
        type: 'error',
        title: 'Analysis Error',
        content: errorMessage,
        metadata: {
          errorType: error instanceof Error ? error.name : 'Unknown',
        },
      })

      setAnalysisError(errorMessage)
    }
  }

  const handleApplySuggestion = (id: string) => {
    if (!document) return

    const suggestion = suggestions.find((s) => s.id === id)
    if (!suggestion) return

    const newLayers = applySuggestion(document.layers, suggestion)
    updateLayers(newLayers)
    markApplied(id)
  }

  const handleApplyAll = () => {
    if (!document) return

    let newLayers = document.layers
    for (const suggestion of suggestions) {
      if (!suggestion.applied && !suggestion.ignored) {
        newLayers = applySuggestion(newLayers, suggestion)
        markApplied(suggestion.id)
      }
    }
    updateLayers(newLayers)
  }

  const pendingCount = suggestions.filter(
    (s) => !s.applied && !s.ignored
  ).length

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex-shrink-0 p-3 border-b border-canvas-700/50">
        <div className="flex items-center gap-2 mb-3">
          <Sparkles className="w-5 h-5 text-cyber-400" />
          <h3 className="font-semibold text-canvas-100 flex-1">AI 分析助手</h3>
          <button
            onClick={() => setDebugPanelOpen(true)}
            className="p-1.5 hover:bg-canvas-700/50 rounded-lg transition-colors group"
            title="打开调试面板"
          >
            <Bug className="w-4 h-4 text-canvas-400 group-hover:text-cyber-400" />
          </button>
        </div>

        <button
          onClick={handleAnalyze}
          disabled={isAnalyzing || !document}
          className="w-full flex items-center justify-center gap-2 py-2.5 bg-gradient-to-r from-cyber-500 to-cyber-600 hover:from-cyber-400 hover:to-cyber-500 text-white rounded-lg font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-cyber-500/20"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="w-4 h-4 spinner" />
              <span>分析中...</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              <span>发送给 AI 分析</span>
            </>
          )}
        </button>

        {aiConfig.provider !== 'claude-cli' && !currentConfig.apiKey && (
          <p className="mt-2 text-xs text-amber-400/80 text-center">
            请先在设置中配置 API Key
          </p>
        )}
        {aiConfig.provider === 'claude-cli' && (
          <p className="mt-2 text-xs text-cyber-400/80 text-center">
            本地 Claude CLI 模式（无需 API Key）
          </p>
        )}
      </div>

      {/* Error */}
      {analysisError && (
        <div className="flex-shrink-0 m-3 p-3 bg-red-500/10 border border-red-500/30 rounded-lg">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-sm text-red-400">{analysisError}</p>
              <button
                onClick={handleAnalyze}
                className="mt-2 text-xs text-red-300 hover:text-red-200 underline"
              >
                重试
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Suggestions List */}
      <div className="flex-1 overflow-y-auto p-3">
        <SuggestionList
          suggestions={suggestions}
          onApply={handleApplySuggestion}
          onIgnore={ignoreSuggestion}
        />
      </div>

      {/* Actions */}
      {suggestions.length > 0 && (
        <div className="flex-shrink-0 p-3 border-t border-canvas-700/50 space-y-2">
          <div className="flex items-center gap-2">
            {pendingCount > 0 && (
              <>
                <button
                  onClick={handleApplyAll}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-accent-500/20 hover:bg-accent-500/30 text-accent-400 rounded-lg text-sm font-medium transition-colors"
                >
                  <Sparkles className="w-4 h-4" />
                  应用全部 ({pendingCount})
                </button>
                <button
                  onClick={() => setDiffModalOpen(true)}
                  className="flex items-center justify-center gap-1.5 p-2 bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 rounded-lg transition-colors"
                  title="预览变更"
                >
                  <GitCompare className="w-4 h-4" />
                </button>
              </>
            )}

            <button
              onClick={clearSuggestions}
              className="flex items-center justify-center gap-1.5 p-2 bg-canvas-700/30 hover:bg-canvas-700/50 text-canvas-400 rounded-lg transition-colors"
              title="清除建议"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            {rawResponse && (
              <button
                onClick={() => setShowRawResponse(!showRawResponse)}
                className={`flex items-center justify-center gap-1.5 p-2 rounded-lg transition-colors ${
                  showRawResponse
                    ? 'bg-canvas-600/50 text-canvas-200'
                    : 'bg-canvas-700/30 hover:bg-canvas-700/50 text-canvas-400'
                }`}
                title="查看原始响应"
              >
                <Code className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Raw Response */}
          {showRawResponse && rawResponse && (
            <div className="mt-2 p-2 bg-canvas-900 rounded-lg border border-canvas-700/50 max-h-48 overflow-auto">
              <pre className="text-xs text-canvas-400 font-mono whitespace-pre-wrap">
                {rawResponse}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Debug Panel Modal */}
      <DebugPanel 
        isOpen={debugPanelOpen} 
        onClose={() => setDebugPanelOpen(false)} 
      />

      {/* Diff Modal */}
      {document && (
        <DiffModal
          isOpen={diffModalOpen}
          onClose={() => setDiffModalOpen(false)}
          originalLayers={document.layers}
          suggestions={suggestions}
        />
      )}
    </div>
  )
}
