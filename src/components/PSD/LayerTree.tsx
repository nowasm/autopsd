import { ChevronDown, ChevronRight, Trash2, FolderPlus, Search } from 'lucide-react'
import { useState, useMemo } from 'react'
import { usePsdStore, useSelectedLayers } from '../../store/psdStore'
import { LayerItem } from './LayerItem'
import { flattenLayers } from '../../core/psd/parser'
import type { LayerInfo } from '../../core/psd/types'

export function LayerTree() {
  const document = usePsdStore((state) => state.document)
  const selectedLayerIds = usePsdStore((state) => state.selectedLayerIds)
  const deleteSelectedLayers = usePsdStore((state) => state.deleteSelectedLayers)
  const updateLayers = usePsdStore((state) => state.updateLayers)
  const clearSelection = usePsdStore((state) => state.clearSelection)

  const [searchQuery, setSearchQuery] = useState('')
  const [allExpanded, setAllExpanded] = useState(true)

  const selectedLayers = useSelectedLayers()

  const filteredLayers = useMemo(() => {
    if (!document || !searchQuery.trim()) return document?.layers || []

    const query = searchQuery.toLowerCase()
    const flat = flattenLayers(document.layers)
    const matchingIds = new Set(
      flat.filter((l) => l.name.toLowerCase().includes(query)).map((l) => l.id)
    )

    // Include parents of matching layers
    function includeParents(layers: LayerInfo[]): LayerInfo[] {
      return layers
        .map((layer) => {
          if (matchingIds.has(layer.id)) {
            return layer
          }
          if (layer.children) {
            const filteredChildren = includeParents(layer.children)
            if (filteredChildren.length > 0) {
              return { ...layer, children: filteredChildren }
            }
          }
          return null
        })
        .filter((l): l is NonNullable<typeof l> => l !== null)
    }

    return includeParents(document.layers)
  }, [document, searchQuery])

  const toggleAllExpanded = () => {
    if (!document) return

    const newExpanded = !allExpanded
    setAllExpanded(newExpanded)

    function updateExpanded(layers: LayerInfo[]): LayerInfo[] {
      return layers.map((layer) => ({
        ...layer,
        expanded: newExpanded,
        children: layer.children ? updateExpanded(layer.children) : undefined,
      }))
    }

    updateLayers(updateExpanded(document.layers))
  }

  if (!document) {
    return (
      <div className="h-full flex items-center justify-center text-canvas-500 text-sm">
        <p>暂无图层</p>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col">
      {/* Toolbar */}
      <div className="flex-shrink-0 p-2 border-b border-canvas-700/50 space-y-2">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-canvas-500" />
          <input
            type="text"
            placeholder="搜索图层..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 bg-canvas-800/50 border border-canvas-700/50 rounded-lg text-sm text-canvas-200 placeholder:text-canvas-500"
          />
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1">
          <button
            onClick={toggleAllExpanded}
            className="flex items-center gap-1.5 px-2 py-1 text-xs text-canvas-400 hover:text-canvas-200 hover:bg-canvas-700/50 rounded"
          >
            {allExpanded ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>全部折叠</span>
              </>
            ) : (
              <>
                <ChevronRight className="w-3.5 h-3.5" />
                <span>全部展开</span>
              </>
            )}
          </button>

          <div className="flex-1" />

          {selectedLayerIds.length > 1 && (
            <button
              className="flex items-center gap-1.5 px-2 py-1 text-xs text-canvas-400 hover:text-canvas-200 hover:bg-canvas-700/50 rounded"
              title="将选中的图层分组"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>分组</span>
            </button>
          )}

          {selectedLayerIds.length > 0 && (
            <button
              onClick={() => {
                if (confirm(`确定删除 ${selectedLayerIds.length} 个图层吗？`)) {
                  deleteSelectedLayers()
                }
              }}
              className="flex items-center gap-1.5 px-2 py-1 text-xs text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>删除</span>
            </button>
          )}
        </div>
      </div>

      {/* Layer List */}
      <div className="flex-1 overflow-y-auto">
        {filteredLayers.length > 0 ? (
          filteredLayers.map((layer) => (
            <LayerItem key={layer.id} layer={layer} depth={0} />
          ))
        ) : (
          <div className="p-4 text-center text-canvas-500 text-sm">
            {searchQuery ? '未找到匹配的图层' : '无图层'}
          </div>
        )}
      </div>

      {/* Selection Info */}
      {selectedLayers.length > 0 && (
        <div className="flex-shrink-0 p-2 border-t border-canvas-700/50 bg-canvas-800/30">
          <div className="flex items-center justify-between text-xs">
            <span className="text-canvas-400">
              已选择 {selectedLayers.length} 个图层
            </span>
            <button
              onClick={clearSelection}
              className="text-canvas-500 hover:text-canvas-300"
            >
              取消选择
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
