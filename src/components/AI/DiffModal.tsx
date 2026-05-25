import { useState, useMemo } from 'react'
import { X, Edit3, Trash2, Move, FolderPlus, Layers, ArrowRight, ChevronDown, ChevronRight } from 'lucide-react'
import type { LayerInfo, AISuggestion } from '../../core/psd/types'
import { findLayerById, resolveLayerLocator } from '../../core/psd/parser'

interface DiffModalProps {
  isOpen: boolean
  onClose: () => void
  originalLayers: LayerInfo[]
  suggestions: AISuggestion[]
}

interface DiffItem {
  id: string
  type: 'rename' | 'delete' | 'move' | 'group' | 'merge'
  originalPath: string
  originalName: string
  newPath?: string
  newName?: string
  reason: string
  suggestion: AISuggestion
}

function computeDiff(
  originalLayers: LayerInfo[],
  suggestions: AISuggestion[]
): DiffItem[] {
  const pendingSuggestions = suggestions.filter(s => !s.applied && !s.ignored)
  const diffs: DiffItem[] = []

  for (const suggestion of pendingSuggestions) {
    // 优先用解析好的 targetId 定位，避免同名图层路径冲突
    const originalLayer = suggestion.targetId
      ? findLayerById(originalLayers, suggestion.targetId)
      : resolveLayerLocator(originalLayers, suggestion.target)

    switch (suggestion.type) {
      case 'rename': {
        const newName = (suggestion.action as { newName?: string }).newName
        if (originalLayer && newName) {
          diffs.push({
            id: suggestion.id,
            type: 'rename',
            originalPath: suggestion.target,
            originalName: originalLayer.name,
            newName: newName,
            reason: suggestion.reason,
            suggestion,
          })
        }
        break
      }

      case 'delete': {
        if (originalLayer) {
          diffs.push({
            id: suggestion.id,
            type: 'delete',
            originalPath: suggestion.target,
            originalName: originalLayer.name,
            reason: suggestion.reason,
            suggestion,
          })
        }
        break
      }

      case 'move': {
        const moveTo = (suggestion.action as { moveTo?: string }).moveTo
        if (originalLayer && moveTo !== undefined) {
          const newPath = moveTo ? `${moveTo}/${originalLayer.name}` : originalLayer.name
          diffs.push({
            id: suggestion.id,
            type: 'move',
            originalPath: suggestion.target,
            originalName: originalLayer.name,
            newPath: newPath,
            reason: suggestion.reason,
            suggestion,
          })
        }
        break
      }

      case 'group': {
        const groupName = (suggestion.action as { groupName?: string }).groupName
        const targets = (suggestion.action as { targets?: string[] }).targets || [suggestion.target]
        if (groupName) {
          diffs.push({
            id: suggestion.id,
            type: 'group',
            originalPath: targets.join(', '),
            originalName: `${targets.length} 个图层`,
            newName: groupName,
            reason: suggestion.reason,
            suggestion,
          })
        }
        break
      }

      case 'merge': {
        const mergeTargets = (suggestion.action as { targets?: string[] }).targets || [suggestion.target]
        diffs.push({
          id: suggestion.id,
          type: 'merge',
          originalPath: mergeTargets.join(', '),
          originalName: `${mergeTargets.length} 个图层`,
          newName: 'MergedLayer',
          reason: suggestion.reason,
          suggestion,
        })
        break
      }
    }
  }

  return diffs
}

const DiffIcon = ({ type }: { type: DiffItem['type'] }) => {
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
      return null
  }
}

const getTypeName = (type: DiffItem['type']) => {
  switch (type) {
    case 'rename':
      return '重命名'
    case 'delete':
      return '删除'
    case 'move':
      return '层级移动'
    case 'group':
      return '新建分组'
    case 'merge':
      return '合并图层'
    default:
      return '操作'
  }
}

const getTypeColor = (type: DiffItem['type']) => {
  switch (type) {
    case 'rename':
      return 'bg-blue-500/10 text-blue-400 border-blue-500/30'
    case 'delete':
      return 'bg-red-500/10 text-red-400 border-red-500/30'
    case 'move':
      return 'bg-amber-500/10 text-amber-400 border-amber-500/30'
    case 'group':
      return 'bg-green-500/10 text-green-400 border-green-500/30'
    case 'merge':
      return 'bg-purple-500/10 text-purple-400 border-purple-500/30'
    default:
      return 'bg-canvas-700/50 text-canvas-400 border-canvas-600/50'
  }
}

function DiffItemCard({ diff }: { diff: DiffItem }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className={`rounded-lg border ${getTypeColor(diff.type)} overflow-hidden`}>
      <div 
        className="p-3 cursor-pointer hover:bg-white/5 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5">
            <DiffIcon type={diff.type} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs font-medium px-1.5 py-0.5 bg-canvas-700/50 rounded">
                {getTypeName(diff.type)}
              </span>
              <button className="text-canvas-500 hover:text-canvas-300 transition-colors">
                {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </button>
            </div>
            
            {/* Diff Visualization */}
            <div className="space-y-1">
              {diff.type === 'rename' && (
                <div className="flex items-center gap-2 flex-wrap">
                  <code className="px-2 py-1 bg-red-500/20 text-red-300 rounded text-xs line-through">
                    {diff.originalName}
                  </code>
                  <ArrowRight className="w-4 h-4 text-canvas-500 flex-shrink-0" />
                  <code className="px-2 py-1 bg-green-500/20 text-green-300 rounded text-xs">
                    {diff.newName}
                  </code>
                </div>
              )}

              {diff.type === 'delete' && (
                <div className="flex items-center gap-2">
                  <code className="px-2 py-1 bg-red-500/20 text-red-300 rounded text-xs line-through">
                    {diff.originalPath}
                  </code>
                  <span className="text-xs text-red-400/70">将被删除</span>
                </div>
              )}

              {diff.type === 'move' && (
                <div className="space-y-1">
                  <div className="flex items-center gap-1 text-xs">
                    <span className="text-canvas-500">从:</span>
                    <code className="px-2 py-1 bg-red-500/20 text-red-300 rounded line-through">
                      {diff.originalPath}
                    </code>
                  </div>
                  <div className="flex items-center gap-1 text-xs">
                    <span className="text-canvas-500">到:</span>
                    <code className="px-2 py-1 bg-green-500/20 text-green-300 rounded">
                      {diff.newPath}
                    </code>
                  </div>
                </div>
              )}

              {diff.type === 'group' && (
                <div className="space-y-1">
                  <div className="text-xs text-canvas-400">
                    将 <span className="text-amber-400">{diff.originalName}</span> 合并到新分组:
                  </div>
                  <code className="px-2 py-1 bg-green-500/20 text-green-300 rounded text-xs inline-block">
                    {diff.newName}
                  </code>
                </div>
              )}

              {diff.type === 'merge' && (
                <div className="space-y-1">
                  <div className="text-xs text-canvas-400">
                    将 <span className="text-purple-400">{diff.originalName}</span> 合并为:
                  </div>
                  <code className="px-2 py-1 bg-purple-500/20 text-purple-300 rounded text-xs inline-block">
                    {diff.newName}
                  </code>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Expanded Reason */}
      {expanded && (
        <div className="px-3 pb-3 pt-0">
          <div className="p-2 bg-canvas-900/50 rounded text-xs text-canvas-400 border-l-2 border-canvas-600">
            <span className="text-canvas-500 font-medium">原因: </span>
            {diff.reason}
          </div>
        </div>
      )}
    </div>
  )
}

export function DiffModal({ isOpen, onClose, originalLayers, suggestions }: DiffModalProps) {
  const diffs = useMemo(() => computeDiff(originalLayers, suggestions), [originalLayers, suggestions])

  // Group diffs by type for statistics
  const stats = useMemo(() => {
    const result = {
      rename: 0,
      delete: 0,
      move: 0,
      group: 0,
      merge: 0,
    }
    for (const diff of diffs) {
      result[diff.type]++
    }
    return result
  }, [diffs])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-2xl max-h-[85vh] bg-canvas-900 rounded-xl shadow-2xl border border-canvas-700/50 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex-shrink-0 flex items-center justify-between p-4 border-b border-canvas-700/50">
          <div>
            <h2 className="text-lg font-semibold text-canvas-100">修改预览</h2>
            <p className="text-sm text-canvas-500 mt-0.5">
              共 {diffs.length} 项变更待应用
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-canvas-700/50 rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-canvas-400" />
          </button>
        </div>

        {/* Stats Bar */}
        {diffs.length > 0 && (
          <div className="flex-shrink-0 px-4 py-3 border-b border-canvas-700/30 bg-canvas-800/30">
            <div className="flex items-center gap-4 flex-wrap">
              {stats.rename > 0 && (
                <div className="flex items-center gap-1.5 text-xs">
                  <Edit3 className="w-3.5 h-3.5 text-blue-400" />
                  <span className="text-blue-400">{stats.rename} 重命名</span>
                </div>
              )}
              {stats.delete > 0 && (
                <div className="flex items-center gap-1.5 text-xs">
                  <Trash2 className="w-3.5 h-3.5 text-red-400" />
                  <span className="text-red-400">{stats.delete} 删除</span>
                </div>
              )}
              {stats.move > 0 && (
                <div className="flex items-center gap-1.5 text-xs">
                  <Move className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-amber-400">{stats.move} 移动</span>
                </div>
              )}
              {stats.group > 0 && (
                <div className="flex items-center gap-1.5 text-xs">
                  <FolderPlus className="w-3.5 h-3.5 text-green-400" />
                  <span className="text-green-400">{stats.group} 分组</span>
                </div>
              )}
              {stats.merge > 0 && (
                <div className="flex items-center gap-1.5 text-xs">
                  <Layers className="w-3.5 h-3.5 text-purple-400" />
                  <span className="text-purple-400">{stats.merge} 合并</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {diffs.length === 0 ? (
            <div className="text-center py-8 text-canvas-500">
              没有待应用的变更
            </div>
          ) : (
            <div className="space-y-3">
              {diffs.map((diff) => (
                <DiffItemCard key={diff.id} diff={diff} />
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex-shrink-0 flex items-center justify-end gap-3 p-4 border-t border-canvas-700/50 bg-canvas-800/30">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-canvas-700/50 hover:bg-canvas-700 text-canvas-300 rounded-lg text-sm font-medium transition-colors"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  )
}
