import type { LayerInfo, AISuggestion } from '../psd/types'
import { findLayerByPath, resolveLayerLocator } from '../psd/parser'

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

// ============================================================
// 基于唯一 id 的操作 —— id 在整个文档生命周期内稳定，不会因为
// 重命名 / 合并而失效，因此应用建议时一律按 id 定位。
// ============================================================

/** 按 id 重命名单个图层（只命中一个节点） */
export function renameLayerById(
  layers: LayerInfo[],
  id: string,
  newName: string
): LayerInfo[] {
  return layers.map((layer) => {
    if (layer.id === id) {
      const parts = layer.path.split('/')
      parts[parts.length - 1] = newName
      const newPath = parts.join('/')
      const renamed: LayerInfo = { ...layer, name: newName, path: newPath }
      if (layer.children) {
        renamed.children = layer.children.map((c) =>
          updateChildrenPaths(c, newPath)
        )
      }
      return renamed
    }
    if (layer.children) {
      return { ...layer, children: renameLayerById(layer.children, id, newName) }
    }
    return layer
  })
}

/** 按 id 删除单个图层 */
export function deleteLayerById(layers: LayerInfo[], id: string): LayerInfo[] {
  return layers
    .filter((layer) => layer.id !== id)
    .map((layer) =>
      layer.children
        ? { ...layer, children: deleteLayerById(layer.children, id) }
        : layer
    )
}

/** 把一张离屏 canvas 压缩成缩略图 dataURL */
function makeThumbnail(source: HTMLCanvasElement, maxSize = 48): string | undefined {
  const scale = Math.min(maxSize / source.width, maxSize / source.height, 1)
  const w = Math.max(1, Math.floor(source.width * scale))
  const h = Math.max(1, Math.floor(source.height * scale))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  if (!ctx) return undefined
  ctx.drawImage(source, 0, 0, w, h)
  return c.toDataURL('image/png')
}

interface CompositeResult {
  canvas: HTMLCanvasElement
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * 把若干图层（含其可见子层）的像素合成到一张新的 canvas 上。
 * 这才是「合并」真正该做的事 —— 旧实现只保留第一个子层的位图，
 * 其余像素全部丢失。
 */
function compositeLayers(sources: LayerInfo[]): CompositeResult | null {
  const draws: { canvas: HTMLCanvasElement; left: number; top: number }[] = []
  const collect = (l: LayerInfo): void => {
    if (l.visible === false) return
    if (l.children && l.children.length > 0) {
      l.children.forEach(collect)
      return
    }
    const c = l.originalLayer?.canvas as HTMLCanvasElement | undefined
    if (c && c.width > 0 && c.height > 0) {
      draws.push({ canvas: c, left: l.left, top: l.top })
    }
  }
  sources.forEach(collect)
  if (draws.length === 0) return null

  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const d of draws) {
    left = Math.min(left, d.left)
    top = Math.min(top, d.top)
    right = Math.max(right, d.left + d.canvas.width)
    bottom = Math.max(bottom, d.top + d.canvas.height)
  }
  const width = Math.max(1, Math.round(right - left))
  const height = Math.max(1, Math.round(bottom - top))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  for (const d of draws) {
    ctx.drawImage(d.canvas, Math.round(d.left - left), Math.round(d.top - top))
  }
  return { canvas, left, top, right: left + width, bottom: top + height }
}

/** 用一组源图层构造合并后的新图层 */
function buildMergedLayer(
  matched: LayerInfo[],
  newName: string,
  containerPath: string
): LayerInfo {
  const newPath = containerPath ? `${containerPath}/${newName}` : newName
  const composite = compositeLayers(matched)

  let left: number
  let top: number
  let right: number
  let bottom: number
  let originalLayer: LayerInfo['originalLayer']
  let thumbnail: string | undefined

  if (composite) {
    left = Math.round(composite.left)
    top = Math.round(composite.top)
    right = Math.round(composite.right)
    bottom = Math.round(composite.bottom)
    originalLayer = {
      name: newName,
      left,
      top,
      right,
      bottom,
      canvas: composite.canvas,
      blendMode: 'normal',
      // ag-psd v29 的 Layer.opacity ∈ [0, 1]
      opacity: 1,
    } as unknown as LayerInfo['originalLayer']
    thumbnail = makeThumbnail(composite.canvas)
  } else {
    // 没有可用像素时退化为边界并集，至少完成结构合并
    left = Math.min(...matched.map((l) => l.left))
    top = Math.min(...matched.map((l) => l.top))
    right = Math.max(...matched.map((l) => l.right))
    bottom = Math.max(...matched.map((l) => l.bottom))
    originalLayer = matched[0].originalLayer
    thumbnail = matched[0].thumbnail
  }

  return {
    id: `merged_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name: newName,
    type: 'layer',
    visible: matched.some((l) => l.visible),
    opacity: 1,
    blendMode: 'normal',
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
    path: newPath,
    originalLayer,
    thumbnail,
    selected: false,
    expanded: false,
  }
}

/**
 * 把一组兄弟图层（按 id 指定）合并为一个新图层。
 * id 必须是同一容器下的直接子节点；合并节点插入到第一个匹配项的位置。
 */
export function mergeLayersByIds(
  layers: LayerInfo[],
  ids: string[],
  newName: string
): LayerInfo[] {
  const idSet = new Set(ids)
  if (idSet.size < 2) {
    console.warn('[mergeLayersByIds] 待合并图层不足 2 个，跳过:', ids)
    return layers
  }

  const mergeInContainer = (
    siblings: LayerInfo[],
    containerPath: string
  ): LayerInfo[] => {
    const matchedIdx: number[] = []
    siblings.forEach((s, i) => {
      if (idSet.has(s.id)) matchedIdx.push(i)
    })
    if (matchedIdx.length < 2) return siblings
    const matched = matchedIdx.map((i) => siblings[i])
    const firstIdx = matchedIdx[0]
    const merged = buildMergedLayer(matched, newName, containerPath)
    const next = siblings.filter((_, i) => !matchedIdx.includes(i))
    next.splice(firstIdx, 0, merged)
    return next
  }

  // 命中根级
  if (layers.filter((l) => idSet.has(l.id)).length >= 2) {
    return mergeInContainer(layers, '')
  }
  // 在树里找到「直接子节点中包含 ≥2 个目标」的容器
  const walk = (nodes: LayerInfo[]): LayerInfo[] =>
    nodes.map((node) => {
      if (
        node.children &&
        node.children.filter((c) => idSet.has(c.id)).length >= 2
      ) {
        return { ...node, children: mergeInContainer(node.children, node.path) }
      }
      if (node.children) {
        return { ...node, children: walk(node.children) }
      }
      return node
    })
  return walk(layers)
}

/** 按 id 把一组兄弟图层包进一个新建分组 */
export function groupLayersByIds(
  layers: LayerInfo[],
  ids: string[],
  groupName: string
): LayerInfo[] {
  const idSet = new Set(ids)
  if (idSet.size === 0) return layers

  const groupInContainer = (
    siblings: LayerInfo[],
    containerPath: string
  ): LayerInfo[] => {
    const matchedIdx: number[] = []
    siblings.forEach((s, i) => {
      if (idSet.has(s.id)) matchedIdx.push(i)
    })
    if (matchedIdx.length === 0) return siblings
    const matched = matchedIdx.map((i) => siblings[i])
    const firstIdx = matchedIdx[0]
    const groupPath = containerPath ? `${containerPath}/${groupName}` : groupName
    const newGroup: LayerInfo = {
      id: `group_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name: groupName,
      type: 'group',
      visible: true,
      opacity: 1,
      blendMode: 'normal',
      left: Math.min(...matched.map((l) => l.left)),
      top: Math.min(...matched.map((l) => l.top)),
      right: Math.max(...matched.map((l) => l.right)),
      bottom: Math.max(...matched.map((l) => l.bottom)),
      width: 0,
      height: 0,
      path: groupPath,
      originalLayer: matched[0].originalLayer,
      children: matched.map((l) => updateChildrenPaths(l, groupPath)),
      expanded: true,
    }
    newGroup.width = newGroup.right - newGroup.left
    newGroup.height = newGroup.bottom - newGroup.top
    const next = siblings.filter((_, i) => !matchedIdx.includes(i))
    next.splice(firstIdx, 0, newGroup)
    return next
  }

  if (layers.some((l) => idSet.has(l.id))) {
    return groupInContainer(layers, '')
  }
  const walk = (nodes: LayerInfo[]): LayerInfo[] =>
    nodes.map((node) => {
      if (node.children && node.children.some((c) => idSet.has(c.id))) {
        return { ...node, children: groupInContainer(node.children, node.path) }
      }
      if (node.children) {
        return { ...node, children: walk(node.children) }
      }
      return node
    })
  return walk(layers)
}

/** 按 id 把图层移动到另一个父组（destParentId 为空串表示根级） */
export function moveLayerById(
  layers: LayerInfo[],
  id: string,
  destParentId: string
): LayerInfo[] {
  let moving: LayerInfo | null = null
  const pluck = (nodes: LayerInfo[]): LayerInfo[] =>
    nodes
      .filter((n) => {
        if (n.id === id) {
          moving = n
          return false
        }
        return true
      })
      .map((n) => (n.children ? { ...n, children: pluck(n.children) } : n))
  const result = pluck(layers)
  if (!moving) return layers
  const node = moving as LayerInfo

  if (!destParentId) {
    return [...result, updateChildrenPaths(node, '')]
  }
  const insert = (nodes: LayerInfo[]): LayerInfo[] =>
    nodes.map((n) => {
      if (n.id === destParentId && n.type === 'group') {
        return {
          ...n,
          children: [
            ...(n.children ?? []),
            updateChildrenPaths(node, n.path),
          ],
        }
      }
      if (n.children) return { ...n, children: insert(n.children) }
      return n
    })
  return insert(result)
}

// ============================================================
// 建议目标解析 —— 在「生成建议时」一次性把 AI 返回的路径 / 名字
// 解析成稳定的图层 id，之后应用一律按 id 操作。
// ============================================================

/** 在父组的直接子层里，按名字（可带 [k] 后缀）匹配出 id 列表 */
function resolveChildNames(parent: LayerInfo, names: string[]): string[] {
  const children = parent.children ?? []
  const used = new Set<number>()
  const ids: string[] = []
  for (const raw of names) {
    const trimmed = String(raw).trim()
    const m = /^(.*?)\s*\[(\d+)\]\s*$/.exec(trimmed)
    const base = (m ? m[1] : trimmed).trim()
    const wantK = m ? parseInt(m[2], 10) : 0
    if (wantK > 0) {
      let count = 0
      for (let i = 0; i < children.length; i++) {
        if (children[i].name === base) {
          count++
          if (count === wantK && !used.has(i)) {
            used.add(i)
            ids.push(children[i].id)
            break
          }
        }
      }
    } else {
      const idx = children.findIndex((c, i) => !used.has(i) && c.name === base)
      if (idx >= 0) {
        used.add(idx)
        ids.push(children[idx].id)
      }
    }
  }
  return ids
}

/**
 * 把 AI 返回的建议批量解析：为每条建议补上 targetId / mergeIds / moveToId。
 * 必须在「图层树尚未被任何建议修改」时调用（即拿到 AI 响应后立即调用），
 * 这样后续无论以什么顺序应用，都能按稳定 id 命中正确节点。
 */
export function resolveSuggestionTargets(
  suggestions: AISuggestion[],
  layers: LayerInfo[]
): AISuggestion[] {
  return suggestions.map((s) => {
    const resolved: AISuggestion = { ...s }
    const action = (s.action ?? {}) as Record<string, unknown>
    const targetLayer = resolveLayerLocator(layers, s.target)
    resolved.targetId = targetLayer?.id

    if (s.type === 'merge' || s.type === 'group') {
      const ids: string[] = []
      const targets = action.targets
      const mergeChildren = action.mergeChildren
      if (Array.isArray(targets) && targets.length > 0) {
        // targets 是完整定位路径数组
        for (const t of targets) {
          const l = resolveLayerLocator(layers, String(t))
          if (l) ids.push(l.id)
        }
      } else if (
        Array.isArray(mergeChildren) &&
        mergeChildren.length > 0 &&
        targetLayer
      ) {
        // target 是父组，mergeChildren 是子层名字（带 '/' 的当完整路径）
        const names = (mergeChildren as unknown[]).map((n) => String(n))
        const asPaths = names.filter((n) => n.includes('/'))
        const asNames = names.filter((n) => !n.includes('/'))
        for (const p of asPaths) {
          const l = resolveLayerLocator(layers, p)
          if (l) ids.push(l.id)
        }
        ids.push(...resolveChildNames(targetLayer, asNames))
      } else if (
        targetLayer &&
        targetLayer.children &&
        targetLayer.children.length > 0
      ) {
        // 只给了 target 且它是一个组 —— 合并它的全部直接子层
        ids.push(...targetLayer.children.map((c) => c.id))
      }
      resolved.mergeIds = ids
    }

    if (s.type === 'move') {
      const moveTo = action.moveTo
      if (typeof moveTo === 'string') {
        resolved.moveToId =
          moveTo === '' ? '' : resolveLayerLocator(layers, moveTo)?.id
      }
    }

    return resolved
  })
}

/** 应用单条建议（全部按解析好的 id 操作，路径失效不再影响结果） */
export function applySuggestion(
  layers: LayerInfo[],
  suggestion: AISuggestion
): LayerInfo[] {
  const action = (suggestion.action ?? {}) as Record<string, unknown>

  // 兼容：万一建议没有经过 resolveSuggestionTargets，这里临时解析一次
  const targetId =
    suggestion.targetId ?? resolveLayerLocator(layers, suggestion.target)?.id

  switch (suggestion.type) {
    case 'rename': {
      const newName = action.newName as string | undefined
      if (targetId && newName) return renameLayerById(layers, targetId, newName)
      console.warn('[applySuggestion] rename 未能定位目标:', suggestion.target)
      return layers
    }

    case 'delete': {
      if (targetId) return deleteLayerById(layers, targetId)
      console.warn('[applySuggestion] delete 未能定位目标:', suggestion.target)
      return layers
    }

    case 'merge': {
      const newName = (action.newName as string) || 'spMerged'
      const ids = suggestion.mergeIds ?? []
      if (ids.length >= 2) return mergeLayersByIds(layers, ids, newName)
      console.warn(
        '[applySuggestion] merge 没有足够的可合并图层（需 ≥2）:',
        suggestion
      )
      return layers
    }

    case 'group': {
      const groupName = action.groupName as string | undefined
      const ids =
        suggestion.mergeIds && suggestion.mergeIds.length > 0
          ? suggestion.mergeIds
          : targetId
          ? [targetId]
          : []
      if (groupName && ids.length > 0) {
        return groupLayersByIds(layers, ids, groupName)
      }
      console.warn('[applySuggestion] group 缺少 groupName 或目标:', suggestion)
      return layers
    }

    case 'move': {
      if (targetId && suggestion.moveToId !== undefined) {
        return moveLayerById(layers, targetId, suggestion.moveToId)
      }
      console.warn('[applySuggestion] move 未能定位目标:', suggestion)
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
