import { create } from 'zustand'
import type { PsdDocument, LayerInfo, TransformOperation } from '../core/psd/types'
import { findLayerById, flattenLayers } from '../core/psd/parser'
import { useAIStore } from './aiStore'

interface PsdState {
  document: PsdDocument | null
  selectedLayerIds: string[]
  hoveredLayerId: string | null
  operationHistory: TransformOperation[]
  historyIndex: number
  isLoading: boolean
  error: string | null

  // Actions
  setDocument: (doc: PsdDocument | null) => void
  selectLayer: (id: string, multiSelect?: boolean) => void
  clearSelection: () => void
  setHoveredLayer: (id: string | null) => void
  toggleLayerExpanded: (id: string) => void
  toggleLayerVisibility: (id: string) => void
  renameLayer: (id: string, newName: string) => void
  deleteSelectedLayers: () => void
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
  updateLayers: (layers: LayerInfo[]) => void
}

function updateLayerInTree(
  layers: LayerInfo[],
  id: string,
  updater: (layer: LayerInfo) => LayerInfo
): LayerInfo[] {
  return layers.map((layer) => {
    if (layer.id === id) {
      return updater(layer)
    }
    if (layer.children) {
      return {
        ...layer,
        children: updateLayerInTree(layer.children, id, updater),
      }
    }
    return layer
  })
}

/**
 * 重建图层树的父子引用关系
 * 在更新图层后调用，确保 parent 引用指向正确的对象
 */
function rebuildParentReferences(
  layers: LayerInfo[],
  parent?: LayerInfo
): LayerInfo[] {
  return layers.map((layer) => {
    const updatedLayer = { ...layer, parent }
    if (layer.children) {
      updatedLayer.children = rebuildParentReferences(layer.children, updatedLayer)
    }
    return updatedLayer
  })
}

/**
 * 递归更新所有子图层的路径
 * 当父图层被重命名时，需要更新所有子图层的路径前缀
 */
function updateChildrenPaths(
  children: LayerInfo[],
  newParentPath: string
): LayerInfo[] {
  return children.map((child) => {
    const newPath = `${newParentPath}/${child.name}`
    const updatedChild: LayerInfo = {
      ...child,
      path: newPath,
    }
    if (child.children) {
      updatedChild.children = updateChildrenPaths(child.children, newPath)
    }
    return updatedChild
  })
}

function removeLayersFromTree(layers: LayerInfo[], idsToRemove: Set<string>): LayerInfo[] {
  return layers
    .filter((layer) => !idsToRemove.has(layer.id))
    .map((layer) => {
      if (layer.children) {
        return {
          ...layer,
          children: removeLayersFromTree(layer.children, idsToRemove),
        }
      }
      return layer
    })
}

export const usePsdStore = create<PsdState>((set, get) => ({
  document: null,
  selectedLayerIds: [],
  hoveredLayerId: null,
  operationHistory: [],
  historyIndex: -1,
  isLoading: false,
  error: null,

  setDocument: (doc) => {
    // 清除上一次的 AI 建议 + 功能实装提示词
    useAIStore.getState().clearSuggestions()
    useAIStore.getState().clearFunctionalSpec()

    set({
      document: doc,
      selectedLayerIds: [],
      hoveredLayerId: null,
      operationHistory: [],
      historyIndex: -1,
      error: null,
    })
  },

  selectLayer: (id, multiSelect = false) => {
    set((state) => {
      if (multiSelect) {
        const isSelected = state.selectedLayerIds.includes(id)
        return {
          selectedLayerIds: isSelected
            ? state.selectedLayerIds.filter((i) => i !== id)
            : [...state.selectedLayerIds, id],
        }
      }
      return { selectedLayerIds: [id] }
    })
  },

  clearSelection: () => {
    set({ selectedLayerIds: [] })
  },

  setHoveredLayer: (id) => {
    set({ hoveredLayerId: id })
  },

  toggleLayerExpanded: (id) => {
    const { document } = get()
    if (!document) return

    let newLayers = updateLayerInTree(document.layers, id, (layer) => ({
      ...layer,
      expanded: !layer.expanded,
    }))

    // 重建父子引用关系
    newLayers = rebuildParentReferences(newLayers)

    set({
      document: { ...document, layers: newLayers },
    })
  },

  toggleLayerVisibility: (id) => {
    const { document } = get()
    if (!document) return

    let newLayers = updateLayerInTree(document.layers, id, (layer) => ({
      ...layer,
      visible: !layer.visible,
    }))

    // 重建父子引用关系，确保 isLayerEffectivelyVisible 正确工作
    newLayers = rebuildParentReferences(newLayers)

    set({
      document: { ...document, layers: newLayers },
    })
  },

  renameLayer: (id, newName) => {
    const { document } = get()
    if (!document) return

    const layer = findLayerById(document.layers, id)
    if (!layer) return

    const oldPath = layer.path
    const pathParts = oldPath.split('/')
    pathParts[pathParts.length - 1] = newName
    const newPath = pathParts.join('/')

    let newLayers = updateLayerInTree(document.layers, id, (l) => {
      const renamed: LayerInfo = {
        ...l,
        name: newName,
        path: newPath,
      }
      // 递归更新所有子图层的路径
      if (l.children) {
        renamed.children = updateChildrenPaths(l.children, newPath)
      }
      return renamed
    })

    // 重建父子引用关系
    newLayers = rebuildParentReferences(newLayers)

    set({
      document: { ...document, layers: newLayers },
    })
  },

  deleteSelectedLayers: () => {
    const { document, selectedLayerIds } = get()
    if (!document || selectedLayerIds.length === 0) return

    const idsToRemove = new Set(selectedLayerIds)
    let newLayers = removeLayersFromTree(document.layers, idsToRemove)
    
    // 重建父子引用关系
    newLayers = rebuildParentReferences(newLayers)

    set({
      document: { ...document, layers: newLayers },
      selectedLayerIds: [],
    })
  },

  setLoading: (loading) => {
    set({ isLoading: loading })
  },

  setError: (error) => {
    set({ error, isLoading: false })
  },

  updateLayers: (layers) => {
    const { document } = get()
    if (!document) return
    // 重建父子引用关系，确保 parent 引用指向正确的对象
    const updatedLayers = rebuildParentReferences(layers)
    set({ document: { ...document, layers: updatedLayers } })
  },
}))

// Selectors
export const useSelectedLayers = () => {
  const document = usePsdStore((state) => state.document)
  const selectedIds = usePsdStore((state) => state.selectedLayerIds)

  if (!document) return []

  const flat = flattenLayers(document.layers)
  return flat.filter((layer) => selectedIds.includes(layer.id))
}
