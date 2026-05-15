import type { LayerInfo, AISuggestion } from '../psd/types'
import { findLayerByPath, flattenLayers } from '../psd/parser'

/**
 * 递归更新图层及其所有子图层的路径前缀
 * 当父图层的路径改变时，需要更新所有子图层的路径
 */
function updateChildrenPaths(layer: LayerInfo, newParentPath: string): LayerInfo {
  const updatedLayer = {
    ...layer,
    path: newParentPath ? `${newParentPath}/${layer.name}` : layer.name,
  }
  
  if (layer.children) {
    updatedLayer.children = layer.children.map(child => 
      updateChildrenPaths(child, updatedLayer.path)
    )
  }
  
  return updatedLayer
}

export function renameLayer(
  layers: LayerInfo[],
  targetPath: string,
  newName: string
): LayerInfo[] {
  return layers.map((layer) => {
    if (layer.path === targetPath) {
      const pathParts = layer.path.split('/')
      pathParts[pathParts.length - 1] = newName
      const newPath = pathParts.join('/')

      const renamedLayer: LayerInfo = {
        ...layer,
        name: newName,
        path: newPath,
      }
      
      // 递归更新所有子图层的路径
      if (layer.children) {
        renamedLayer.children = layer.children.map(child => 
          updateChildrenPaths(child, newPath)
        )
      }

      return renamedLayer
    }

    if (layer.children) {
      return {
        ...layer,
        children: renameLayer(layer.children, targetPath, newName),
      }
    }

    return layer
  })
}

export function deleteLayer(
  layers: LayerInfo[],
  targetPath: string
): LayerInfo[] {
  return layers
    .filter((layer) => layer.path !== targetPath)
    .map((layer) => {
      if (layer.children) {
        return {
          ...layer,
          children: deleteLayer(layer.children, targetPath),
        }
      }
      return layer
    })
}

export function moveLayer(
  layers: LayerInfo[],
  sourcePath: string,
  targetParentPath: string
): LayerInfo[] {
  // Find the source layer
  const sourceLayer = findLayerByPath(layers, sourcePath)
  if (!sourceLayer) return layers

  // Remove from original position
  let newLayers = deleteLayer(layers, sourcePath)

  // Create a copy with updated path
  const newLayerName = sourceLayer.name
  const newPath = targetParentPath
    ? `${targetParentPath}/${newLayerName}`
    : newLayerName

  // 使用 updateChildrenPaths 递归更新所有子图层的路径
  const movedLayer = updateChildrenPaths(
    { ...sourceLayer, name: sourceLayer.name },
    targetParentPath
  )

  // Add to target position
  if (!targetParentPath) {
    // Add to root
    newLayers = [...newLayers, movedLayer]
  } else {
    // Add to specific parent
    newLayers = addLayerToParent(newLayers, targetParentPath, movedLayer)
  }

  return newLayers
}

function addLayerToParent(
  layers: LayerInfo[],
  parentPath: string,
  newLayer: LayerInfo
): LayerInfo[] {
  return layers.map((layer) => {
    if (layer.path === parentPath && layer.type === 'group') {
      return {
        ...layer,
        children: [...(layer.children || []), newLayer],
      }
    }

    if (layer.children) {
      return {
        ...layer,
        children: addLayerToParent(layer.children, parentPath, newLayer),
      }
    }

    return layer
  })
}

export function groupLayers(
  layers: LayerInfo[],
  layerPaths: string[],
  groupName: string
): LayerInfo[] {
  if (layerPaths.length === 0) return layers

  // Find all layers to group
  const layersToGroup = layerPaths
    .map((path) => findLayerByPath(layers, path))
    .filter((l): l is LayerInfo => l !== undefined)

  if (layersToGroup.length === 0) return layers

  // Determine the parent path (use common parent or root)
  const firstLayerPath = layerPaths[0]
  const pathParts = firstLayerPath.split('/')
  const parentPath = pathParts.slice(0, -1).join('/')

  // Remove original layers
  let newLayers = layers
  for (const path of layerPaths) {
    newLayers = deleteLayer(newLayers, path)
  }

  // Create new group
  const groupPath = parentPath ? `${parentPath}/${groupName}` : groupName
  const newGroup: LayerInfo = {
    id: `group_${Date.now()}`,
    name: groupName,
    type: 'group',
    visible: true,
    opacity: 1,
    blendMode: 'normal',
    left: Math.min(...layersToGroup.map((l) => l.left)),
    top: Math.min(...layersToGroup.map((l) => l.top)),
    right: Math.max(...layersToGroup.map((l) => l.right)),
    bottom: Math.max(...layersToGroup.map((l) => l.bottom)),
    width: 0,
    height: 0,
    path: groupPath,
    originalLayer: layersToGroup[0].originalLayer,
    // 递归更新所有子图层的路径（包括嵌套的子图层）
    children: layersToGroup.map((l) => updateChildrenPaths(l, groupPath)),
    expanded: true,
  }

  // Calculate proper dimensions
  newGroup.width = newGroup.right - newGroup.left
  newGroup.height = newGroup.bottom - newGroup.top

  // Add group to layers
  if (!parentPath) {
    newLayers = [...newLayers, newGroup]
  } else {
    newLayers = addLayerToParent(newLayers, parentPath, newGroup)
  }

  return newLayers
}

export function applySuggestion(
  layers: LayerInfo[],
  suggestion: AISuggestion
): LayerInfo[] {
  switch (suggestion.type) {
    case 'rename': {
      const newName = (suggestion.action as { newName?: string }).newName
      if (newName) {
        return renameLayer(layers, suggestion.target, newName)
      }
      break
    }

    case 'delete': {
      return deleteLayer(layers, suggestion.target)
    }

    case 'move': {
      const moveTo = (suggestion.action as { moveTo?: string }).moveTo
      if (moveTo !== undefined) {
        return moveLayer(layers, suggestion.target, moveTo)
      }
      break
    }

    case 'group': {
      const groupName = (suggestion.action as { groupName?: string }).groupName
      const targets = (suggestion.action as { targets?: string[] }).targets || [
        suggestion.target,
      ]
      if (groupName) {
        return groupLayers(layers, targets, groupName)
      }
      break
    }

    case 'merge': {
      // For merge, we would need canvas operations which are complex
      // For now, just group them and mark for manual merge
      const mergeTargets = (suggestion.action as { targets?: string[] })
        .targets || [suggestion.target]
      return groupLayers(layers, mergeTargets, 'MergedLayer')
    }
  }

  return layers
}

export function applyMultipleSuggestions(
  layers: LayerInfo[],
  suggestions: AISuggestion[]
): LayerInfo[] {
  let result = layers

  for (const suggestion of suggestions) {
    if (!suggestion.applied && !suggestion.ignored) {
      result = applySuggestion(result, suggestion)
    }
  }

  return result
}
