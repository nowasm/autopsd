import { RotateCcw, HelpCircle, Edit3 } from 'lucide-react'

interface PromptEditorProps {
  label: string
  value: string
  onChange: (value: string) => void
  onReset: () => void
  placeholder?: string
  help?: string
  /** 是否已被修改（相比默认值） */
  isModified?: boolean
}

export function PromptEditor({
  label,
  value,
  onChange,
  onReset,
  placeholder,
  help,
  isModified,
}: PromptEditorProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-canvas-200">{label}</label>
          {isModified && (
            <div className="flex items-center gap-1 px-1.5 py-0.5 bg-amber-500/10 text-amber-400 text-xs rounded">
              <Edit3 className="w-3 h-3" />
              已修改
            </div>
          )}
          {help && (
            <div className="group relative">
              <HelpCircle className="w-4 h-4 text-canvas-500 cursor-help" />
              <div className="absolute bottom-full left-0 mb-2 w-64 p-2 bg-canvas-800 border border-canvas-600 rounded-lg text-xs text-canvas-300 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50">
                {help}
              </div>
            </div>
          )}
        </div>
        <button
          onClick={onReset}
          className="flex items-center gap-1 text-xs text-canvas-500 hover:text-canvas-300 transition-colors"
        >
          <RotateCcw className="w-3 h-3" />
          重置
        </button>
      </div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full h-40 px-3 py-2 bg-canvas-800/50 border border-canvas-700/50 rounded-lg text-sm text-canvas-200 font-mono resize-none focus:border-cyber-400/50 placeholder:text-canvas-600"
      />
      <p className="text-xs text-canvas-500">
        可用变量: {'{{engine}}'}, {'{{width}}'}, {'{{height}}'}, {'{{layerCount}}'}, {'{{layerTree}}'}, {'{{engineRules}}'}
      </p>
    </div>
  )
}
