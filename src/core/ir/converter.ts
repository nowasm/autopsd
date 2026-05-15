/**
 * IR 转换器 - 将 LayerInfo 转换为 IRNode
 * 
 * 这是连接 PSD 解析层与 AI/规则引擎的核心桥梁
 */

import type { 
  LayerInfo, 
  PsdDocument, 
  IRNode, 
  IRDocument, 
  IRNodeType,
  CocosComponentType 
} from '../psd/types'
import { flattenLayers } from '../psd/parser'

/**
 * 从 LayerInfo 类型推断 IRNodeType
 */
function inferNodeType(layer: LayerInfo): IRNodeType {
  switch (layer.type) {
    case 'group':
      return 'container'
    case 'text':
      return 'text'
    case 'shape':
    case 'layer':
      return 'image'
    default:
      return 'unknown'
  }
}

/**
 * 从 IRNodeType 推断默认的 Cocos 组件类型
 */
function inferDefaultComponent(nodeType: IRNodeType): CocosComponentType {
  switch (nodeType) {
    case 'container':
      return 'Node'
    case 'image':
      return 'Sprite'
    case 'text':
      return 'Label'
    case 'button':
      return 'Button'
    case 'scroll':
      return 'ScrollView'
    case 'input':
      return 'EditBox'
    case 'toggle':
      return 'Toggle'
    case 'slider':
      return 'Slider'
    case 'progress':
      return 'ProgressBar'
    case 'list':
      return 'Node' // List 通常是 Node + Layout
    default:
      return 'Node'
  }
}

/**
 * 计算默认锚点
 * 根据节点在父容器中的位置推断合适的锚点
 */
function calculateAnchor(
  layer: LayerInfo, 
  parentWidth?: number, 
  parentHeight?: number
): [number, number] {
  // 默认居中锚点
  if (!parentWidth || !parentHeight) {
    return [0.5, 0.5]
  }

  const centerX = layer.left + layer.width / 2
  const centerY = layer.top + layer.height / 2
  
  // 计算相对位置
  const relX = centerX / parentWidth
  const relY = centerY / parentHeight

  // 根据位置推断锚点
  // 左侧 (0-0.3), 中间 (0.3-0.7), 右侧 (0.7-1)
  let anchorX = 0.5
  if (relX < 0.3) anchorX = 0
  else if (relX > 0.7) anchorX = 1

  let anchorY = 0.5
  if (relY < 0.3) anchorY = 0
  else if (relY > 0.7) anchorY = 1

  return [anchorX, anchorY]
}

/**
 * 提取文本内容和样式
 */
function extractTextInfo(layer: LayerInfo): { 
  content?: string
  style?: IRNode['textStyle'] 
} {
  if (layer.type !== 'text') {
    return {}
  }

  const textData = layer.originalLayer?.text
  if (!textData) {
    return { content: layer.name }
  }

  return {
    content: textData.text || layer.name,
    style: {
      fontSize: textData.style?.fontSize,
      fontFamily: textData.style?.font?.name,
      color: textData.style?.fillColor 
        ? `rgba(${textData.style.fillColor.r ?? 0}, ${textData.style.fillColor.g ?? 0}, ${textData.style.fillColor.b ?? 0}, ${textData.style.fillColor.a ?? 1})`
        : undefined,
      align: textData.paragraphStyle?.justification as 'left' | 'center' | 'right' | undefined
    }
  }
}

/**
 * 将单个 LayerInfo 转换为 IRNode
 */
export function layerToIRNode(
  layer: LayerInfo,
  parentWidth?: number,
  parentHeight?: number
): IRNode {
  const nodeType = inferNodeType(layer)
  const textInfo = extractTextInfo(layer)
  
  const irNode: IRNode = {
    id: layer.id,
    name: layer.name,
    originalName: layer.name,
    nodeType,
    rect: {
      x: layer.left,
      y: layer.top,
      w: layer.width,
      h: layer.height
    },
    anchor: calculateAnchor(layer, parentWidth, parentHeight),
    visible: layer.visible,
    opacity: layer.opacity,
    children: [],
    rawLayers: [layer.id],
    tags: [],
    suggestedComponent: inferDefaultComponent(nodeType),
    componentConfidence: nodeType === 'unknown' ? 0.5 : 0.8,
    sourceLayer: layer,
    textContent: textInfo.content,
    textStyle: textInfo.style
  }

  // 递归转换子节点
  if (layer.children && layer.children.length > 0) {
    irNode.children = layer.children.map(child => 
      layerToIRNode(child, layer.width, layer.height)
    )
  }

  return irNode
}

/**
 * 将 PsdDocument 转换为 IRDocument
 */
export function psdToIRDocument(document: PsdDocument): IRDocument {
  const nodes = document.layers.map(layer => 
    layerToIRNode(layer, document.width, document.height)
  )

  const allLayers = flattenLayers(document.layers)
  const allIRNodes = flattenIRNodes(nodes)

  return {
    width: document.width,
    height: document.height,
    fileName: document.fileName,
    nodes,
    metadata: {
      createdAt: new Date().toISOString(),
      originalLayerCount: allLayers.length,
      irNodeCount: allIRNodes.length,
      aiOptimized: false,
      targetEngine: undefined
    }
  }
}

/**
 * 扁平化 IR 节点树
 */
export function flattenIRNodes(nodes: IRNode[]): IRNode[] {
  const result: IRNode[] = []

  function traverse(nodeList: IRNode[]) {
    for (const node of nodeList) {
      result.push(node)
      if (node.children.length > 0) {
        traverse(node.children)
      }
    }
  }

  traverse(nodes)
  return result
}

/**
 * 根据 ID 查找 IR 节点
 */
export function findIRNodeById(nodes: IRNode[], id: string): IRNode | undefined {
  const flat = flattenIRNodes(nodes)
  return flat.find(node => node.id === id)
}

/**
 * 根据名称查找 IR 节点
 */
export function findIRNodesByName(nodes: IRNode[], name: string): IRNode[] {
  const flat = flattenIRNodes(nodes)
  return flat.filter(node => node.name === name || node.originalName === name)
}

/**
 * 统计 IR 节点
 */
export function countIRNodes(nodes: IRNode[]): number {
  return flattenIRNodes(nodes).length
}

/**
 * 获取节点类型统计
 */
export function getNodeTypeStats(nodes: IRNode[]): Record<IRNodeType, number> {
  const flat = flattenIRNodes(nodes)
  const stats: Record<string, number> = {}

  for (const node of flat) {
    stats[node.nodeType] = (stats[node.nodeType] || 0) + 1
  }

  return stats as Record<IRNodeType, number>
}

/**
 * 将 IR 节点树转换为文本树（用于 AI 分析）
 */
export function irNodesToTextTree(nodes: IRNode[], indent = 0): string {
  let result = ''
  const prefix = '  '.repeat(indent)

  for (const node of nodes) {
    const typeIcon = 
      node.nodeType === 'container' ? '📁' :
      node.nodeType === 'text' ? '📝' :
      node.nodeType === 'button' ? '🔘' :
      node.nodeType === 'image' ? '🖼️' :
      '⬡'
    
    const visibilityIcon = node.visible ? '👁️' : '🚫'
    const tags = node.tags.length > 0 ? ` [${node.tags.join(', ')}]` : ''
    const component = node.suggestedComponent ? ` → ${node.suggestedComponent}` : ''

    result += `${prefix}${typeIcon} ${visibilityIcon} ${node.name} (${node.rect.w}x${node.rect.h})${tags}${component}\n`

    if (node.children.length > 0) {
      result += irNodesToTextTree(node.children, indent + 1)
    }
  }

  return result
}

/**
 * 深度克隆 IR 节点
 */
export function cloneIRNode(node: IRNode): IRNode {
  return {
    ...node,
    rect: { ...node.rect },
    anchor: [...node.anchor] as [number, number],
    children: node.children.map(cloneIRNode),
    rawLayers: [...node.rawLayers],
    tags: [...node.tags],
    textStyle: node.textStyle ? { ...node.textStyle } : undefined
  }
}

/**
 * 深度克隆 IR 文档
 */
export function cloneIRDocument(doc: IRDocument): IRDocument {
  return {
    ...doc,
    nodes: doc.nodes.map(cloneIRNode),
    metadata: { ...doc.metadata }
  }
}
