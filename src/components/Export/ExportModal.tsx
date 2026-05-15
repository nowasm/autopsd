import { useState } from 'react'
import { X, Download, FileImage, FileJson, FileCode, Layers, Loader2, Check, Gamepad2 } from 'lucide-react'
import { usePsdStore } from '../../store/psdStore'
import { useSettingsStore } from '../../store/settingsStore'
import { exportAll } from '../../core/export/exporter'

interface ExportModalProps {
  isOpen: boolean
  onClose: () => void
}

export function ExportModal({ isOpen, onClose }: ExportModalProps) {
  const document = usePsdStore((state) => state.document)
  const { defaultExportScale, trimTransparency } = useSettingsStore()

  const [exportPsd, setExportPsd] = useState(true)
  const [exportPng, setExportPng] = useState(true)
  const [exportJson, setExportJson] = useState(true)
  const [exportHtml, setExportHtml] = useState(true)
  const [exportCocosPrefab, setExportCocosPrefab] = useState(false)
  const [scale, setScale] = useState(defaultExportScale)
  const [trim, setTrim] = useState(trimTransparency)
  const [prefix, setPrefix] = useState('')
  const [isExporting, setIsExporting] = useState(false)
  const [exportComplete, setExportComplete] = useState(false)

  if (!isOpen || !document) return null

  const handleExport = async () => {
    setIsExporting(true)
    setExportComplete(false)

    try {
      const blob = await exportAll(document, {
        exportPsd,
        exportPng,
        exportJson,
        exportHtml,
        exportCocosPrefab,
        trimTransparency: trim,
        scale,
        outputPrefix: prefix || document.fileName.replace('.psd', ''),
      })

      // Download the zip file
      const url = URL.createObjectURL(blob)
      const a = window.document.createElement('a')
      a.href = url
      a.download = `${prefix || document.fileName.replace('.psd', '')}_export.zip`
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

  const exportOptions = [
    {
      id: 'psd',
      label: 'PSD 文件',
      description: '导出调整后的 PSD 文件',
      icon: Layers,
      checked: exportPsd,
      onChange: setExportPsd,
    },
    {
      id: 'png',
      label: 'PNG 图片',
      description: '导出所有可见图层为 PNG',
      icon: FileImage,
      checked: exportPng,
      onChange: setExportPng,
    },
    {
      id: 'json',
      label: '布局 JSON',
      description: '导出图层位置和尺寸信息',
      icon: FileJson,
      checked: exportJson,
      onChange: setExportJson,
    },
    {
      id: 'html',
      label: '预览 HTML',
      description: '生成可在浏览器中预览的页面',
      icon: FileCode,
      checked: exportHtml,
      onChange: setExportHtml,
    },
    {
      id: 'cocos',
      label: 'Cocos Prefab',
      description: '导出 Cocos Creator 3.x Prefab',
      icon: Gamepad2,
      checked: exportCocosPrefab,
      onChange: setExportCocosPrefab,
    },
  ]

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-md bg-canvas-900 border border-canvas-700/50 rounded-xl shadow-2xl overflow-hidden animate-slide-up">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-canvas-700/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-accent-500 to-accent-600 flex items-center justify-center">
              <Download className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-canvas-100">导出资源</h2>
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

        {/* Content */}
        <div className="p-4 space-y-4">
          {/* Export Options */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-canvas-300">导出内容</label>
            <div className="grid grid-cols-2 gap-2">
              {exportOptions.map((option) => (
                <label
                  key={option.id}
                  className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                    option.checked
                      ? 'bg-accent-500/10 border-accent-500/30'
                      : 'bg-canvas-800/30 border-canvas-700/30 hover:border-canvas-600/50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={option.checked}
                    onChange={(e) => option.onChange(e.target.checked)}
                    className="mt-0.5"
                  />
                  <div className="flex-1">
                    <div className="flex items-center gap-1.5">
                      <option.icon className="w-4 h-4 text-canvas-400" />
                      <span className="text-sm font-medium text-canvas-200">
                        {option.label}
                      </span>
                    </div>
                    <p className="text-xs text-canvas-500 mt-0.5">
                      {option.description}
                    </p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Output Prefix */}
          <div>
            <label className="block text-sm font-medium text-canvas-300 mb-2">
              输出文件名前缀
            </label>
            <input
              type="text"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              placeholder={document.fileName.replace('.psd', '')}
              className="w-full px-3 py-2 bg-canvas-800/50 border border-canvas-700/50 rounded-lg text-canvas-200 text-sm placeholder:text-canvas-600"
            />
          </div>

          {/* PNG Options */}
          {exportPng && (
            <div className="p-3 bg-canvas-800/30 rounded-lg space-y-3">
              <h4 className="text-xs font-medium text-canvas-400 uppercase tracking-wider">
                PNG 导出选项
              </h4>

              <div className="flex items-center justify-between">
                <span className="text-sm text-canvas-300">导出缩放</span>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min="0.25"
                    max="2"
                    step="0.25"
                    value={scale}
                    onChange={(e) => setScale(parseFloat(e.target.value))}
                    className="w-24"
                  />
                  <span className="text-xs text-canvas-400 w-10 text-right">
                    {scale * 100}%
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-sm text-canvas-300">裁剪透明像素</span>
                <input
                  type="checkbox"
                  checked={trim}
                  onChange={(e) => setTrim(e.target.checked)}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-4 border-t border-canvas-700/50">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-canvas-400 hover:text-canvas-200 transition-colors"
          >
            取消
          </button>
          <button
            onClick={handleExport}
            disabled={isExporting || (!exportPsd && !exportPng && !exportJson && !exportHtml && !exportCocosPrefab)}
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
                <span>开始导出</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
