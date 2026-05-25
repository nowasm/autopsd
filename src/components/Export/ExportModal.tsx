import { useState } from 'react'
import {
  X,
  Download,
  Layers,
  Loader2,
  Check,
  Sparkles,
  Clipboard,
  RefreshCw,
  AlertCircle,
} from 'lucide-react'
import { usePsdStore } from '../../store/psdStore'
import { useAIStore } from '../../store/aiStore'
import {
  useSettingsStore,
  getCurrentProviderConfig,
} from '../../store/settingsStore'
import { exportPsd } from '../../core/export/exporter'
import { getAdapter } from '../../core/ai/bridge'
import {
  buildFunctionalSpecPrompts,
  generateThumbnail,
} from '../../core/ai/prompts'
import { getDocumentCompositeForAI } from '../../core/psd/parser'

interface ExportModalProps {
  isOpen: boolean
  onClose: () => void
}

export function ExportModal({ isOpen, onClose }: ExportModalProps) {
  const document = usePsdStore((state) => state.document)
  const { aiConfig } = useSettingsStore()
  const currentConfig = getCurrentProviderConfig({ aiConfig })
  const {
    functionalSpec,
    isGeneratingSpec,
    specError,
    setFunctionalSpec,
    setGeneratingSpec,
    setSpecError,
  } = useAIStore()

  const [prefix, setPrefix] = useState('')
  const [isExporting, setIsExporting] = useState(false)
  const [exportComplete, setExportComplete] = useState(false)
  const [copyState, setCopyState] = useState<'idle' | 'copied'>('idle')

  if (!isOpen || !document) return null

  const handleExport = async () => {
    setIsExporting(true)
    setExportComplete(false)

    try {
      const blob = await exportPsd(document)
      const fileName =
        (prefix || document.fileName.replace(/\.psd$/i, '')) + '.psd'

      const url = URL.createObjectURL(blob)
      const a = window.document.createElement('a')
      a.href = url
      a.download = fileName
      window.document.body.appendChild(a)
      a.click()
      window.document.body.removeChild(a)
      URL.revokeObjectURL(url)

      setExportComplete(true)
      setTimeout(() => {
        setExportComplete(false)
      }, 1500)
    } catch (error) {
      console.error('Export failed:', error)
      alert('导出失败: ' + (error instanceof Error ? error.message : '未知错误'))
    } finally {
      setIsExporting(false)
    }
  }

  const handleGenerateSpec = async () => {
    if (!document) return
    if (aiConfig.provider !== 'claude-cli' && !currentConfig.apiKey) {
      setSpecError('请先在「设置」里配置 AI Provider 的 API Key')
      return
    }

    setGeneratingSpec(true)

    try {
      const adapter = getAdapter(aiConfig.provider)
      const { systemPrompt, userPrompt } = buildFunctionalSpecPrompts(document)

      // 把合成预览图一起发给 AI —— 视觉信息对功能推断至关重要。
      // 用当前图层树实时合成，避免 PSD 自带合成图为全黑 / 空时把 AI 喂瞎。
      let imageUrl: string | undefined
      const composite = getDocumentCompositeForAI(document)
      if (composite) {
        try {
          imageUrl = await generateThumbnail(composite, 1024, 1024, 0.85)
        } catch (err) {
          console.warn('生成缩略图失败，将不发送图片:', err)
        }
      }

      const response = await adapter.sendRequest(
        { systemPrompt, userPrompt, imageUrl },
        currentConfig.apiKey,
        currentConfig.apiEndpoint,
        currentConfig.model
      )

      const content = response.rawContent.trim()
      if (!content) {
        setSpecError('AI 返回为空')
        return
      }
      setFunctionalSpec(stripCodeFence(content))
    } catch (error) {
      const msg = error instanceof Error ? error.message : '生成失败'
      setSpecError(msg)
    }
  }

  const handleCopy = async () => {
    if (!functionalSpec) return
    try {
      await navigator.clipboard.writeText(functionalSpec)
      setCopyState('copied')
      setTimeout(() => setCopyState('idle'), 1500)
    } catch {
      // fallback: textarea select
      const ta = window.document.createElement('textarea')
      ta.value = functionalSpec
      window.document.body.appendChild(ta)
      ta.select()
      try {
        window.document.execCommand('copy')
        setCopyState('copied')
        setTimeout(() => setCopyState('idle'), 1500)
      } finally {
        window.document.body.removeChild(ta)
      }
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      <div className="relative w-full max-w-2xl max-h-[90vh] bg-canvas-900 border border-canvas-700/50 rounded-xl shadow-2xl overflow-hidden animate-slide-up flex flex-col">
        {/* Header */}
        <div className="flex-shrink-0 flex items-center justify-between p-4 border-b border-canvas-700/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-accent-500 to-accent-600 flex items-center justify-center">
              <Layers className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-canvas-100">导出</h2>
              <p className="text-xs text-canvas-500">{document.fileName}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-canvas-700/50 rounded-lg text-canvas-400 hover:text-canvas-200 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {/* 1) 另存 PSD */}
          <section>
            <h3 className="text-sm font-medium text-canvas-200 mb-2">
              另存为新 PSD
            </h3>
            <input
              type="text"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              placeholder={document.fileName.replace(/\.psd$/i, '')}
              className="w-full px-3 py-2 bg-canvas-800/50 border border-canvas-700/50 rounded-lg text-canvas-200 text-sm placeholder:text-canvas-600"
            />
            <p className="mt-1 text-xs text-canvas-500">
              输出文件名（不含 .psd 后缀）；把当前图层树（含重命名 / 合并后的结构）写出为新的 .psd 文件。
            </p>
            <div className="mt-3 flex justify-end">
              <button
                onClick={handleExport}
                disabled={isExporting}
                className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-accent-500 to-accent-600 hover:from-accent-400 hover:to-accent-500 text-white rounded-lg text-sm font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-accent-500/20"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-4 h-4 spinner" />
                    <span>导出中…</span>
                  </>
                ) : exportComplete ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>完成!</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>另存 PSD</span>
                  </>
                )}
              </button>
            </div>
          </section>

          {/* 分隔 */}
          <div className="h-px bg-canvas-700/40" />

          {/* 2) AI 编码提示词 */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-medium text-canvas-200 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-cyber-400" />
                AI 编码提示词
                <span className="text-xs text-canvas-500 font-normal">
                  （喂给代码生成 AI 用的 UI 功能实装规范）
                </span>
              </h3>
              <div className="flex items-center gap-2">
                {functionalSpec && (
                  <button
                    onClick={handleCopy}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-canvas-700/50 hover:bg-canvas-600/50 text-canvas-200 rounded-lg transition-colors"
                    title="复制到剪贴板"
                  >
                    {copyState === 'copied' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-green-400" />
                        已复制
                      </>
                    ) : (
                      <>
                        <Clipboard className="w-3.5 h-3.5" />
                        复制
                      </>
                    )}
                  </button>
                )}
                <button
                  onClick={handleGenerateSpec}
                  disabled={isGeneratingSpec}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-gradient-to-r from-cyber-500 to-cyber-600 hover:from-cyber-400 hover:to-cyber-500 text-white rounded-lg font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isGeneratingSpec ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 spinner" />
                      生成中…
                    </>
                  ) : functionalSpec ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5" />
                      重新生成
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      生成提示词
                    </>
                  )}
                </button>
              </div>
            </div>

            {specError && (
              <div className="mb-2 p-2 bg-red-500/10 border border-red-500/30 rounded-lg flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-red-400">{specError}</p>
              </div>
            )}

            {functionalSpec ? (
              <textarea
                value={functionalSpec}
                readOnly
                className="w-full h-72 px-3 py-2 bg-canvas-800/50 border border-canvas-700/50 rounded-lg text-xs text-canvas-200 font-mono resize-none focus:border-cyber-400/50"
              />
            ) : (
              <div className="h-72 flex items-center justify-center bg-canvas-800/30 border border-dashed border-canvas-700/50 rounded-lg text-canvas-500 text-sm text-center px-6">
                {isGeneratingSpec ? (
                  <div className="flex flex-col items-center gap-2">
                    <Loader2 className="w-6 h-6 text-cyber-400 spinner" />
                    <p>AI 正在分析设计图与图层结构…</p>
                  </div>
                ) : (
                  <p>
                    点击「生成提示词」，AI 会根据 UI 设计图 + 当前图层树推断界面用途、
                    每个组件的交互行为、UI/UX 规则，生成可以直接喂给代码生成 AI 的
                    Markdown 实装规范。
                  </p>
                )}
              </div>
            )}

            <p className="mt-2 text-xs text-canvas-500">
              生成完成后点「复制」直接粘贴给 Claude / Cursor / Copilot 等代码生成 AI 即可。
            </p>
          </section>
        </div>

        {/* Footer */}
        <div className="flex-shrink-0 flex items-center justify-end gap-3 p-4 border-t border-canvas-700/50">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-canvas-400 hover:text-canvas-200 transition-colors"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * AI 有时会顽固地把 Markdown 套在 ```markdown ... ``` 里。剥掉这层外壳，
 * 让粘贴出来的内容直接就是干净的 Markdown。
 */
function stripCodeFence(text: string): string {
  const m = text.match(/^```(?:markdown|md)?\s*\n?([\s\S]*?)\n?```\s*$/i)
  return m ? m[1].trim() : text
}
