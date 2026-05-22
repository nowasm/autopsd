import { useState } from 'react'
import { X, Download, Layers, Loader2, Check } from 'lucide-react'
import { usePsdStore } from '../../store/psdStore'
import { exportPsd } from '../../core/export/exporter'

interface ExportModalProps {
  isOpen: boolean
  onClose: () => void
}

export function ExportModal({ isOpen, onClose }: ExportModalProps) {
  const document = usePsdStore((state) => state.document)

  const [prefix, setPrefix] = useState('')
  const [isExporting, setIsExporting] = useState(false)
  const [exportComplete, setExportComplete] = useState(false)

  if (!isOpen || !document) return null

  const handleExport = async () => {
    setIsExporting(true)
    setExportComplete(false)

    try {
      const blob = await exportPsd(document)
      const fileName = (prefix || document.fileName.replace(/\.psd$/i, '')) + '.psd'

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
        onClose()
        setExportComplete(false)
      }, 1500)
    } catch (error) {
      console.error('Export failed:', error)
      alert('导出失败: ' + (error instanceof Error ? error.message : '未知错误'))
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      <div className="relative w-full max-w-md bg-canvas-900 border border-canvas-700/50 rounded-xl shadow-2xl overflow-hidden animate-slide-up">
        <div className="flex items-center justify-between p-4 border-b border-canvas-700/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-accent-500 to-accent-600 flex items-center justify-center">
              <Layers className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-canvas-100">另存为新 PSD</h2>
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

        <div className="p-4 space-y-4">
          <div>
            <label className="block text-sm font-medium text-canvas-300 mb-2">
              输出文件名（不含 .psd 后缀）
            </label>
            <input
              type="text"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              placeholder={document.fileName.replace(/\.psd$/i, '')}
              className="w-full px-3 py-2 bg-canvas-800/50 border border-canvas-700/50 rounded-lg text-canvas-200 text-sm placeholder:text-canvas-600"
            />
            <p className="mt-1 text-xs text-canvas-500">
              将当前图层树（含重命名/合并后的结构）写出为新的 .psd 文件。
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 p-4 border-t border-canvas-700/50">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-canvas-400 hover:text-canvas-200 transition-colors"
          >
            取消
          </button>
          <button
            onClick={handleExport}
            disabled={isExporting}
            className="flex items-center gap-2 px-5 py-2 bg-gradient-to-r from-accent-500 to-accent-600 hover:from-accent-400 hover:to-accent-500 text-white rounded-lg text-sm font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-accent-500/20"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-4 h-4 spinner" />
                <span>导出中...</span>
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
      </div>
    </div>
  )
}
