import { FileImage, Layers, Clock, CheckCircle, AlertCircle, Loader2 } from 'lucide-react'
import { usePsdStore } from '../../store/psdStore'
import { useAIStore } from '../../store/aiStore'
import { countLayers } from '../../core/psd/parser'

export function StatusBar() {
  const document = usePsdStore((state) => state.document)
  const isLoading = usePsdStore((state) => state.isLoading)
  const error = usePsdStore((state) => state.error)
  const isAnalyzing = useAIStore((state) => state.isAnalyzing)
  const suggestions = useAIStore((state) => state.suggestions)

  const appliedCount = suggestions.filter((s) => s.applied).length

  return (
    <footer className="h-8 bg-canvas-900/80 backdrop-blur border-t border-canvas-700/50 flex items-center justify-between px-4 text-xs text-canvas-400">
      {/* Left Section */}
      <div className="flex items-center gap-4">
        {document ? (
          <>
            <div className="flex items-center gap-1.5">
              <FileImage className="w-3.5 h-3.5 text-accent-400" />
              <span className="text-canvas-300">{document.fileName}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-canvas-500">|</span>
              <span>
                {document.width} × {document.height}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              <span>{countLayers(document.layers)} 图层</span>
            </div>
          </>
        ) : (
          <span className="text-canvas-500">请拖放或选择 PSD 文件</span>
        )}
      </div>

      {/* Center Section - Status */}
      <div className="flex items-center gap-2">
        {isLoading && (
          <div className="flex items-center gap-1.5 text-cyber-400">
            <Loader2 className="w-3.5 h-3.5 spinner" />
            <span>加载中...</span>
          </div>
        )}
        {isAnalyzing && (
          <div className="flex items-center gap-1.5 text-cyber-400">
            <Loader2 className="w-3.5 h-3.5 spinner" />
            <span>AI 分析中...</span>
          </div>
        )}
        {error && (
          <div className="flex items-center gap-1.5 text-red-400">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Right Section */}
      <div className="flex items-center gap-4">
        {suggestions.length > 0 && (
          <div className="flex items-center gap-1.5">
            <CheckCircle className="w-3.5 h-3.5 text-green-400" />
            <span>
              {appliedCount}/{suggestions.length} 建议已应用
            </span>
          </div>
        )}
        <div className="flex items-center gap-1.5 text-canvas-500">
          <Clock className="w-3.5 h-3.5" />
          <span>{new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
      </div>
    </footer>
  )
}
