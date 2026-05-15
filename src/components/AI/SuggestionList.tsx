import {
  Check,
  X,
  Edit3,
  Trash2,
  Move,
  FolderPlus,
  Layers,
  ChevronRight
} from 'lucide-react'
import type { AISuggestion } from '../../core/psd/types'

interface SuggestionListProps {
  suggestions: AISuggestion[]
  onApply: (id: string) => void
  onIgnore: (id: string) => void
}

const getSuggestionIcon = (type: AISuggestion['type']) => {
  switch (type) {
    case 'rename':
      return <Edit3 className="w-4 h-4 text-blue-400" />
    case 'delete':
      return <Trash2 className="w-4 h-4 text-red-400" />
    case 'move':
      return <Move className="w-4 h-4 text-amber-400" />
    case 'group':
      return <FolderPlus className="w-4 h-4 text-green-400" />
    case 'merge':
      return <Layers className="w-4 h-4 text-purple-400" />
    default:
      return <ChevronRight className="w-4 h-4 text-canvas-400" />
  }
}

const getSuggestionTypeName = (type: AISuggestion['type']) => {
  switch (type) {
    case 'rename':
      return '重命名'
    case 'delete':
      return '删除'
    case 'move':
      return '移动'
    case 'group':
      return '分组'
    case 'merge':
      return '合并'
    default:
      return '操作'
  }
}

export function SuggestionList({
  suggestions,
  onApply,
  onIgnore
}: SuggestionListProps) {
  const pendingSuggestions = suggestions.filter(
    (s) => !s.applied && !s.ignored
  )
  const appliedSuggestions = suggestions.filter((s) => s.applied)
  const ignoredSuggestions = suggestions.filter((s) => s.ignored)

  if (suggestions.length === 0) {
    return (
      <div className="p-4 text-center text-canvas-500 text-sm">
        暂无建议
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Pending Suggestions */}
      {pendingSuggestions.length > 0 && (
        <div>
          <h4 className="text-xs font-medium text-canvas-400 uppercase tracking-wider mb-2">
            待处理 ({pendingSuggestions.length})
          </h4>
          <div className="space-y-2">
            {pendingSuggestions.map((suggestion, index) => (
              <div
                key={suggestion.id}
                className="stagger-item bg-canvas-800/50 rounded-lg p-3 border border-canvas-700/50 hover:border-canvas-600/50 transition-colors"
                style={{ animationDelay: `${index * 0.05}s` }}
              >
                <div className="flex items-start gap-3">
                  <div className="mt-0.5">{getSuggestionIcon(suggestion.type)}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-medium text-canvas-300 px-1.5 py-0.5 bg-canvas-700/50 rounded">
                        {getSuggestionTypeName(suggestion.type)}
                      </span>
                    </div>
                    <p className="text-sm text-canvas-200 font-mono truncate">
                      {suggestion.target}
                    </p>
                    {suggestion.type === 'rename' && (
                      <p className="text-xs text-accent-400 mt-1">
                        → {(suggestion.action as { newName?: string }).newName}
                      </p>
                    )}
                    <p className="text-xs text-canvas-500 mt-2">
                      {suggestion.reason}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-3 pt-2 border-t border-canvas-700/30">
                  <button
                    onClick={() => onApply(suggestion.id)}
                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 bg-green-500/10 hover:bg-green-500/20 text-green-400 rounded text-xs font-medium transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" />
                    应用
                  </button>
                  <button
                    onClick={() => onIgnore(suggestion.id)}
                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 bg-canvas-700/30 hover:bg-canvas-700/50 text-canvas-400 rounded text-xs font-medium transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    忽略
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Applied Suggestions */}
      {appliedSuggestions.length > 0 && (
        <div>
          <h4 className="text-xs font-medium text-green-400/70 uppercase tracking-wider mb-2">
            已应用 ({appliedSuggestions.length})
          </h4>
          <div className="space-y-1">
            {appliedSuggestions.map((suggestion) => (
              <div
                key={suggestion.id}
                className="flex items-center gap-2 py-1.5 px-2 bg-green-500/5 rounded text-sm text-canvas-500"
              >
                <Check className="w-3.5 h-3.5 text-green-400" />
                <span className="truncate">{suggestion.target}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Ignored Suggestions */}
      {ignoredSuggestions.length > 0 && (
        <div>
          <h4 className="text-xs font-medium text-canvas-600 uppercase tracking-wider mb-2">
            已忽略 ({ignoredSuggestions.length})
          </h4>
          <div className="space-y-1">
            {ignoredSuggestions.map((suggestion) => (
              <div
                key={suggestion.id}
                className="flex items-center gap-2 py-1.5 px-2 bg-canvas-800/30 rounded text-sm text-canvas-600 line-through"
              >
                <X className="w-3.5 h-3.5" />
                <span className="truncate">{suggestion.target}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
