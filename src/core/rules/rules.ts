/**
 * 预定义规则集
 * 
 * 包含常用的确定性结构优化规则
 */

import type { IRNode, IRDocument } from '../psd/types'
import type { Rule } from './types'

/**
 * 规则: 单子节点组扁平化
 * 
 * 如果一个容器只包含一个子节点，则将子节点提升到父级位置
 * 这是需求文档中的核心规则示例
 */
export const singleChildFlattenRule: Rule = {
  id: 'single-child-flatten',
  name: '单子节点扁平化',
  description: '将只有一个子节点的容器扁平化，子节点提升到父级位置',
  priority: 'high',
  defaultConfig: { enabled: true },
  
  check(node: IRNode): boolean {
    return (
      node.nodeType === 'container' &&
      node.children.length === 1 &&
      // 只有当子节点是图片类型时才扁平化
      node.children[0].nodeType === 'image'
    )
  },
  
  transform(node: IRNode): IRNode {
    const child = node.children[0]
    return {
      ...child,
      // 保留父节点的名称（如果更有语义）
      name: node.name !== 'Layer' && node.name !== '图层' ? node.name : child.name,
      // 合并原始图层追踪
      rawLayers: [...node.rawLayers, ...child.rawLayers],
      // 合并标签
      tags: [...new Set([...node.tags, ...child.tags])]
    }
  }
}

/**
 * 规则: 隐藏图层删除
 * 
 * 移除 visible = false 的图层
 */
export const hiddenLayerRemoveRule: Rule = {
  id: 'hidden-layer-remove',
  name: '隐藏图层删除',
  description: '移除不可见的图层节点',
  priority: 'high',
  defaultConfig: { enabled: true },
  
  check(node: IRNode): boolean {
    return !node.visible
  },
  
  transform(): null {
    return null // 返回 null 表示删除节点
  }
}

/**
 * 规则: 透明图层删除
 * 
 * 移除 opacity < 0.05 的图层
 */
export const transparentLayerRemoveRule: Rule = {
  id: 'transparent-layer-remove',
  name: '透明图层删除',
  description: '移除几乎完全透明的图层 (opacity < 0.05)',
  priority: 'high',
  defaultConfig: { enabled: true, params: { threshold: 0.05 } },
  
  check(node: IRNode): boolean {
    const threshold = 0.05
    return node.opacity < threshold
  },
  
  transform(): null {
    return null
  }
}

/**
 * 规则: 微小图层删除
 * 
 * 移除尺寸小于 2px 的图层
 */
export const tinyLayerRemoveRule: Rule = {
  id: 'tiny-layer-remove',
  name: '微小图层删除',
  description: '移除尺寸过小的图层 (< 2px)',
  priority: 'medium',
  defaultConfig: { enabled: true, params: { minSize: 2 } },
  
  check(node: IRNode): boolean {
    const minSize = 2
    return node.rect.w < minSize || node.rect.h < minSize
  },
  
  transform(): null {
    return null
  }
}

/**
 * 规则: 参考/标注图层删除
 * 
 * 移除命名包含 ref/guide/标注 等关键词的图层
 */
export const guideLayerRemoveRule: Rule = {
  id: 'guide-layer-remove',
  name: '参考标注删除',
  description: '移除用于参考/标注的辅助图层',
  priority: 'medium',
  defaultConfig: { 
    enabled: true, 
    params: { 
      keywords: ['ref', 'guide', '标注', '参考', '辅助', 'reference', 'annotation', 'helper'] 
    } 
  },
  
  check(node: IRNode): boolean {
    const keywords = ['ref', 'guide', '标注', '参考', '辅助', 'reference', 'annotation', 'helper']
    const nameLower = node.name.toLowerCase()
    return keywords.some(keyword => nameLower.includes(keyword.toLowerCase()))
  },
  
  transform(): null {
    return null
  }
}

/**
 * 规则: 空容器删除
 * 
 * 移除没有子节点的空容器
 */
export const emptyContainerRemoveRule: Rule = {
  id: 'empty-container-remove',
  name: '空容器删除',
  description: '移除没有子节点的空容器',
  priority: 'low',
  defaultConfig: { enabled: true },
  
  check(node: IRNode): boolean {
    return node.nodeType === 'container' && node.children.length === 0
  },
  
  transform(): null {
    return null
  }
}

/**
 * 规则: Copy 后缀清理
 * 
 * 移除图层名称中的 "copy"、"副本" 等后缀
 */
export const copyNameCleanRule: Rule = {
  id: 'copy-name-clean',
  name: 'Copy后缀清理',
  description: '清理图层名称中的 copy/副本 等后缀',
  priority: 'low',
  defaultConfig: { enabled: true },
  
  check(node: IRNode): boolean {
    const patterns = [
      / copy\s*\d*$/i,
      / 副本\s*\d*$/,
      /_copy\s*\d*$/i,
      /\s+\d+$/  // 纯数字后缀如 "图层 123"
    ]
    return patterns.some(pattern => pattern.test(node.name))
  },
  
  transform(node: IRNode): IRNode {
    let cleanName = node.name
    const patterns = [
      / copy\s*\d*$/i,
      / 副本\s*\d*$/,
      /_copy\s*\d*$/i,
      /\s+\d+$/
    ]
    for (const pattern of patterns) {
      cleanName = cleanName.replace(pattern, '')
    }
    return {
      ...node,
      name: cleanName.trim() || node.name // 确保名称不为空
    }
  }
}

/**
 * 规则: 深层嵌套警告
 * 
 * 为嵌套层级超过阈值的节点添加警告标签
 */
export const deepNestingWarnRule: Rule = {
  id: 'deep-nesting-warn',
  name: '深层嵌套警告',
  description: '为嵌套层级过深的节点添加警告标签',
  priority: 'low',
  defaultConfig: { enabled: true, params: { maxDepth: 5 } },
  
  check(node: IRNode, parent?: IRNode, doc?: IRDocument): boolean {
    if (!doc) return false
    
    // 计算当前节点深度
    const depth = calculateDepth(node, doc.nodes)
    const maxDepth = 5
    return depth > maxDepth
  },
  
  transform(node: IRNode): IRNode {
    return {
      ...node,
      tags: [...node.tags, 'deep-nesting']
    }
  }
}

/**
 * 计算节点在树中的深度
 */
function calculateDepth(target: IRNode, nodes: IRNode[], currentDepth = 0): number {
  for (const node of nodes) {
    if (node.id === target.id) {
      return currentDepth
    }
    if (node.children.length > 0) {
      const childDepth = calculateDepth(target, node.children, currentDepth + 1)
      if (childDepth > currentDepth) {
        return childDepth
      }
    }
  }
  return currentDepth
}

/**
 * 所有预定义规则
 */
export const allRules: Rule[] = [
  singleChildFlattenRule,
  hiddenLayerRemoveRule,
  transparentLayerRemoveRule,
  tinyLayerRemoveRule,
  guideLayerRemoveRule,
  emptyContainerRemoveRule,
  copyNameCleanRule,
  deepNestingWarnRule
]

/**
 * 按优先级获取排序后的规则
 */
export function getRulesByPriority(): Rule[] {
  const priorityOrder: Record<string, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3
  }
  
  return [...allRules].sort((a, b) => 
    priorityOrder[a.priority] - priorityOrder[b.priority]
  )
}

/**
 * 根据ID获取规则
 */
export function getRuleById(id: string): Rule | undefined {
  return allRules.find(rule => rule.id === id)
}
