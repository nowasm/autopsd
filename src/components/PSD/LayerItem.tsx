import { useState, memo } from 'react'
import {
  ChevronRight,
  ChevronDown,
  Eye,
  EyeOff,
  Folder,
  Image,
  Type,
  Pentagon,
  GripVertical,
  Pencil,
  Check,
  X
} from 'lucide-react'
import type { LayerInfo } from '../../core/psd/types'
import { usePsdStore } from '../../store/psdStore'
import { useSettingsStore } from '../../store/settingsStore'

interface LayerItemProps {
  layer: LayerInfo
  depth: number
}

const LayerItemComponent = ({ layer, depth }: LayerItemProps) => {
  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState(layer.name)

  const selectedLayerIds = usePsdStore((state) => state.selectedLayerIds)
  const hoveredLayerId = usePsdStore((state) => state.hoveredLayerId)
  const selectLayer = usePsdStore((state) => state.selectLayer)
  const setHoveredLayer = usePsdStore((state) => state.setHoveredLayer)
  const toggleLayerExpanded = usePsdStore((state) => state.toggleLayerExpanded)
  const toggleLayerVisibility = usePsdStore((state) => state.toggleLayerVisibility)
  const renameLayer = usePsdStore((state) => state.renameLayer)
  const showThumbnails = useSettingsStore((state) => state.showThumbnails)

  const isSelected = selectedLayerIds.includes(layer.id)
  const isHovered = hoveredLayerId === layer.id
  const hasChildren = layer.children && layer.children.length > 0

  const getIcon = () => {
    switch (layer.type) {
      case 'group':
        return <Folder className="w-4 h-4 text-amber-400" />
      case 'text':
        return <Type className="w-4 h-4 text-blue-400" />
      case 'shape':
        return <Pentagon className="w-4 h-4 text-purple-400" />
      default:
        return <Image className="w-4 h-4 text-green-400" />
    }
  }

  const handleClick = (e: React.MouseEvent) => {
    selectLayer(layer.id, e.ctrlKey || e.metaKey)
  }

  const handleDoubleClick = () => {
    if (hasChildren) {
      toggleLayerExpanded(layer.id)
    } else {
      setIsEditing(true)
      setEditName(layer.name)
    }
  }

  const handleRename = () => {
    if (editName.trim() && editName !== layer.name) {
      renameLayer(layer.id, editName.trim())
    }
    setIsEditing(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleRename()
    } else if (e.key === 'Escape') {
      setIsEditing(false)
      setEditName(layer.name)
    }
  }

  return (
    <div>
      <div
        className={`layer-item flex items-center gap-1.5 py-1 px-2 cursor-pointer select-none group ${
          isSelected ? 'selected' : ''
        } ${isHovered ? 'bg-canvas-700/30' : ''}`}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        onMouseEnter={() => setHoveredLayer(layer.id)}
        onMouseLeave={() => setHoveredLayer(null)}
      >
        {/* Drag Handle */}
        <GripVertical className="w-3 h-3 text-canvas-600 opacity-0 group-hover:opacity-100 cursor-grab" />

        {/* Expand/Collapse Toggle */}
        {hasChildren ? (
          <button
            onClick={(e) => {
              e.stopPropagation()
              toggleLayerExpanded(layer.id)
            }}
            className="p-0.5 hover:bg-canvas-600/50 rounded"
          >
            {layer.expanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-canvas-400" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-canvas-400" />
            )}
          </button>
        ) : (
          <div className="w-4" />
        )}

        {/* Visibility Toggle */}
        <button
          onClick={(e) => {
            e.stopPropagation()
            toggleLayerVisibility(layer.id)
          }}
          className="p-0.5 hover:bg-canvas-600/50 rounded"
        >
          {layer.visible ? (
            <Eye className="w-3.5 h-3.5 text-canvas-400" />
          ) : (
            <EyeOff className="w-3.5 h-3.5 text-canvas-600" />
          )}
        </button>

        {/* Thumbnail */}
        {showThumbnails && layer.thumbnail && (
          <div className="w-6 h-6 rounded border border-canvas-600 overflow-hidden bg-canvas-800 flex-shrink-0">
            <img
              src={layer.thumbnail}
              alt=""
              className="w-full h-full object-contain"
            />
          </div>
        )}

        {/* Type Icon */}
        {getIcon()}

        {/* Layer Name */}
        {isEditing ? (
          <div className="flex items-center gap-1 flex-1">
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              onKeyDown={handleKeyDown}
              onBlur={handleRename}
              className="flex-1 bg-canvas-700 border border-canvas-500 rounded px-2 py-0.5 text-sm text-canvas-100 focus:border-cyber-400"
              autoFocus
            />
            <button
              onClick={handleRename}
              className="p-0.5 hover:bg-green-500/20 rounded"
            >
              <Check className="w-3.5 h-3.5 text-green-400" />
            </button>
            <button
              onClick={() => {
                setIsEditing(false)
                setEditName(layer.name)
              }}
              className="p-0.5 hover:bg-red-500/20 rounded"
            >
              <X className="w-3.5 h-3.5 text-red-400" />
            </button>
          </div>
        ) : (
          <>
            <span
              className={`flex-1 text-sm truncate ${
                layer.visible ? 'text-canvas-200' : 'text-canvas-500'
              }`}
            >
              {layer.name}
            </span>
            <button
              onClick={(e) => {
                e.stopPropagation()
                setIsEditing(true)
                setEditName(layer.name)
              }}
              className="p-0.5 hover:bg-canvas-600/50 rounded opacity-0 group-hover:opacity-100"
            >
              <Pencil className="w-3 h-3 text-canvas-400" />
            </button>
          </>
        )}

        {/* Dimensions */}
        <span className="text-[10px] text-canvas-500 font-mono opacity-0 group-hover:opacity-100">
          {layer.width}×{layer.height}
        </span>
      </div>

      {/* Children */}
      {hasChildren && layer.expanded && (
        <div>
          {layer.children!.map((child) => (
            <LayerItemComponent key={child.id} layer={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  )
}

export const LayerItem = memo(LayerItemComponent)
