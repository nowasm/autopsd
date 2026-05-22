import type { LayerInfo, AISuggestion } from '../psd/types'
import { findLayerByPath } from '../psd/parser'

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

/**
 * 将一组兄弟图层合并为一个新图层节点
 * - 通过名字匹配（支持同名兄弟，按出现顺序消费）
 * - 合并后的新节点保留所有源图层的并集 bbox
 * - 新节点插入到第一个匹配项的位置
 *
 * @param layers       当前图层树
 * @param parentPath   父组路径，空串表示根
 * @param childNames   要合并的子图层名字（按顺序匹配，重名按次数匹配）
 * @param newName      合并后新图层名字
 * @param mergeParent  当 parentPath 指向叶子时，是否把 parentPath 升级为它的父
 */
export function mergeLayersInParent(
  layers: LayerInfo[],
  parentPath: string,
  childNames: string[],
  newName: string
): LayerInfo[] {
  const merge = (siblings: LayerInfo[], containerPath: string): LayerInfo[] => {
    if (!siblings || siblings.length === 0 || childNames.length === 0) return siblings

    // 按 childNames 顺序依次消费一个未匹配过的兄弟节点，正确处理同名重复
    const matchedIndices: number[] = []
    for (const name of childNames) {
      const idx = siblings.findIndex(
        (s, i) => !matchedIndices.includes(i) && s.name === name
      )
      if (idx >= 0) matchedIndices.push(idx)
    }

    if (matchedIndices.length === 0) return siblings

    const matched = matchedIndices.map((i) => siblings[i])
    const firstIdx = Math.min(...matchedIndices)

    const left = Math.min(...matched.map((l) => l.left))
    const top = Math.min(...matched.map((l) => l.top))
    const right = Math.max(...matched.map((l) => l.right))
    const bottom = Math.max(...matched.map((l) => l.bottom))

    const newPath = containerPath ? `${containerPath}/${newName}` : newName
    const mergedLayer: LayerInfo = {
      id: `merged_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name: newName,
      type: 'layer',
      visible: matched.some((l) => l.visible),
      opacity: matched[0].opacity,
      blendMode: matched[0].blendMode,
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
      path: newPath,
      originalLayer: matched[0].originalLayer,
    }

    const next = siblings.filter((_, i) => !matchedIndices.includes(i))
    next.splice(firstIdx, 0, mergedLayer)
    return next
  }

  // 根级合并
  if (!parentPath) {
    return merge(layers, '')
  }

  // 在树中定位 parentPath 并替换其 children
  const walk = (nodes: LayerInfo[]): LayerInfo[] =>
    nodes.map((node) => {
      if (node.path === parentPath && node.children) {
        return { ...node, children: merge(node.children, node.path) }
      }
      if (node.children) {
        return { ...node, children: walk(node.children) }
      }
      return node
    })

  return walk(layers)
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
      const action = suggestion.action as {
        mergeChildren?: string[]
        targets?: string[]
        newName?: string
      }
      const newName = action.newName || 'spMerged'

      // 情况 A: action.targets 是完整路径数组 —— 按公共父组合并
      if (Array.isArray(action.targets) && action.targets.length > 0) {
        const firstPath = action.targets[0]
        const parentPath = firstPath.includes('/')
          ? firstPath.split('/').slice(0, -1).join('/')
          : ''
        const childNames = action.targets.map((p) => {
          const parts = p.split('/')
          return parts[parts.length - 1]
        })
        return mergeLayersInParent(layers, parentPath, childNames, newName)
      }

      // 情况 B: target 是父组路径, action.mergeChildren 是子图层名字数组
      if (Array.isArray(action.mergeChildren) && action.mergeChildren.length > 0) {
        // target 既可能是父组，也可能是某个叶子。先尝试当父组
        const candidate = findLayerByPath(layers, suggestion.target)
        if (candidate && candidate.children && candidate.children.length > 0) {
          return mergeLayersInParent(
            layers,
            suggestion.target,
            action.mergeChildren,
            newName
          )
        }
        // 否则把 target 视为某个兄弟 —— 用它的父组作为合并容器
        const parentPath = suggestion.target.includes('/')
          ? suggestion.target.split('/').slice(0, -1).join('/')
          : ''
        // 把 target 自身的名字也并入 mergeChildren（如果未包含）
        const targetName = suggestion.target.split('/').pop() || ''
        const names = action.mergeChildren.includes(targetName)
          ? action.mergeChildren
          : [targetName, ...action.mergeChildren]
        return mergeLayersInParent(layers, parentPath, names, newName)
      }

      console.warn('merge 建议缺少 mergeChildren / targets，无法执行:', suggestion)
      return layers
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
