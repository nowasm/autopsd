/**
 * UI 语义模式识别模块
 * 
 * 识别常见的 UI 组件模式，如 Button、Icon+Text、ScrollView 等
 * 结合规则和 AI 建议进行组件推断
 */

import type { 
  IRNode, 
  IRDocument, 
  IRNodeType, 
  CocosComponentType 
} from '../psd/types'
import { flattenIRNodes, cloneIRNode } from '../ir/converter'

/**
 * UI 模式定义
 */
export interface UIPattern {
  /** 模式ID */
  id: string
  /** 模式名称 */
  name: string
  /** 对应的组件类型 */
  componentType: CocosComponentType
  /** 检测函数 */
  detect: (node: IRNode) => PatternMatch | null
}

/**
 * 模式匹配结果
 */
export interface PatternMatch {
  /** 匹配的模式ID */
  patternId: string
  /** 置信度 0-1 */
  confidence: number
  /** 匹配理由 */
  reason: string
  /** 建议的组件类型 */
  componentType: CocosComponentType
  /** 匹配的子节点角色映射 */
  childRoles?: Map<string, string>
}

/**
 * 语义分析结果
 */
export interface SemanticAnalysisResult {
  /** 节点ID */
  nodeId: string
  /** 原始名称 */
  originalName: string
  /** 匹配的模式列表（按置信度排序） */
  matches: PatternMatch[]
  /** 最佳匹配 */
  bestMatch?: PatternMatch
}

// ============================================
// 模式检测辅助函数
// ============================================

/**
 * 检查节点名称是否匹配关键词
 */
function nameMatches(name: string, keywords: string[]): boolean {
  const nameLower = name.toLowerCase()
  return keywords.some(kw => nameLower.includes(kw.toLowerCase()))
}

/**
 * 检查是否有背景图层
 */
function hasBackgroundChild(node: IRNode): IRNode | null {
  const bgKeywords = ['bg', 'background', '背景', 'base']
  return node.children.find(child => 
    child.nodeType === 'image' && nameMatches(child.name, bgKeywords)
  ) || null
}

/**
 * 检查是否有文本图层
 */
function hasTextChild(node: IRNode): IRNode | null {
  return node.children.find(child => child.nodeType === 'text') || null
}

/**
 * 检查是否有图标图层
 */
function hasIconChild(node: IRNode): IRNode | null {
  const iconKeywords = ['icon', 'ico', '图标', 'symbol']
  return node.children.find(child => 
    child.nodeType === 'image' && nameMatches(child.name, iconKeywords)
  ) || null
}

/**
 * 计算节点覆盖率（子节点占父节点面积的比例）
 */
function calculateCoverage(child: IRNode, parent: IRNode): number {
  const childArea = child.rect.w * child.rect.h
  const parentArea = parent.rect.w * parent.rect.h
  return parentArea > 0 ? childArea / parentArea : 0
}

// ============================================
// 预定义 UI 模式
// ============================================

/**
 * 按钮模式检测
 * 
 * 特征：
 * - 容器节点
 * - 包含背景图 + 文本/图标
 * - 名称包含 btn/button
 */
const buttonPattern: UIPattern = {
  id: 'button',
  name: '按钮',
  componentType: 'Button',
  detect(node: IRNode): PatternMatch | null {
    if (node.nodeType !== 'container') return null
    if (node.children.length === 0) return null

    let confidence = 0
    const reasons: string[] = []
    const childRoles = new Map<string, string>()

    // 名称匹配
    const btnKeywords = ['btn', 'button', '按钮', 'submit', 'confirm', 'cancel', 'ok']
    if (nameMatches(node.name, btnKeywords)) {
      confidence += 0.4
      reasons.push('名称包含按钮关键词')
    }

    // 检查背景图
    const bg = hasBackgroundChild(node)
    if (bg) {
      confidence += 0.3
      reasons.push('包含背景图层')
      childRoles.set(bg.id, 'background')
    }

    // 检查文本
    const text = hasTextChild(node)
    if (text) {
      confidence += 0.2
      reasons.push('包含文本图层')
      childRoles.set(text.id, 'label')
    }

    // 检查图标
    const icon = hasIconChild(node)
    if (icon) {
      confidence += 0.1
      reasons.push('包含图标图层')
      childRoles.set(icon.id, 'icon')
    }

    // 尺寸合理性检查（按钮通常不会太大或太小）
    const aspectRatio = node.rect.w / node.rect.h
    if (aspectRatio >= 0.5 && aspectRatio <= 5 && node.rect.w >= 40 && node.rect.h >= 20) {
      confidence += 0.1
      reasons.push('尺寸符合按钮特征')
    }

    if (confidence >= 0.5) {
      return {
        patternId: 'button',
        confidence: Math.min(confidence, 1),
        reason: reasons.join('；'),
        componentType: 'Button',
        childRoles
      }
    }

    return null
  }
}

/**
 * 图标+文本模式检测
 * 
 * 特征：
 * - 容器节点
 * - 包含一个图标 + 一个文本
 * - 横向或纵向排列
 */
const iconTextPattern: UIPattern = {
  id: 'icon-text',
  name: '图标+文本',
  componentType: 'Node',
  detect(node: IRNode): PatternMatch | null {
    if (node.nodeType !== 'container') return null
    if (node.children.length < 2) return null

    const icon = hasIconChild(node)
    const text = hasTextChild(node)

    if (icon && text) {
      const childRoles = new Map<string, string>()
      childRoles.set(icon.id, 'icon')
      childRoles.set(text.id, 'text')

      return {
        patternId: 'icon-text',
        confidence: 0.8,
        reason: '包含图标和文本的组合',
        componentType: 'Node',
        childRoles
      }
    }

    return null
  }
}

/**
 * 滚动视图模式检测
 * 
 * 特征：
 * - 容器节点
 * - 名称包含 scroll/list/content
 * - 可能包含遮罩子节点
 */
const scrollViewPattern: UIPattern = {
  id: 'scroll-view',
  name: '滚动视图',
  componentType: 'ScrollView',
  detect(node: IRNode): PatternMatch | null {
    if (node.nodeType !== 'container') return null

    let confidence = 0
    const reasons: string[] = []

    // 名称匹配
    const scrollKeywords = ['scroll', 'list', 'content', '列表', '滚动', 'view']
    if (nameMatches(node.name, scrollKeywords)) {
      confidence += 0.5
      reasons.push('名称包含滚动视图关键词')
    }

    // 检查是否有 mask 子节点
    const hasMask = node.children.some(child => 
      nameMatches(child.name, ['mask', '遮罩', 'clip'])
    )
    if (hasMask) {
      confidence += 0.3
      reasons.push('包含遮罩子节点')
    }

    // 检查是否有 content 子节点
    const hasContent = node.children.some(child => 
      nameMatches(child.name, ['content', 'container', '内容'])
    )
    if (hasContent) {
      confidence += 0.2
      reasons.push('包含内容容器子节点')
    }

    if (confidence >= 0.5) {
      return {
        patternId: 'scroll-view',
        confidence: Math.min(confidence, 1),
        reason: reasons.join('；'),
        componentType: 'ScrollView'
      }
    }

    return null
  }
}

/**
 * 开关模式检测
 * 
 * 特征：
 * - 名称包含 toggle/switch/check
 * - 可能包含 on/off 状态子节点
 */
const togglePattern: UIPattern = {
  id: 'toggle',
  name: '开关',
  componentType: 'Toggle',
  detect(node: IRNode): PatternMatch | null {
    if (node.nodeType !== 'container') return null

    let confidence = 0
    const reasons: string[] = []

    // 名称匹配
    const toggleKeywords = ['toggle', 'switch', 'check', 'checkbox', '开关', '选择']
    if (nameMatches(node.name, toggleKeywords)) {
      confidence += 0.6
      reasons.push('名称包含开关关键词')
    }

    // 检查是否有 on/off 状态子节点
    const hasOnOff = node.children.some(child => 
      nameMatches(child.name, ['on', 'off', 'checked', 'unchecked', '开', '关'])
    )
    if (hasOnOff) {
      confidence += 0.4
      reasons.push('包含开关状态子节点')
    }

    if (confidence >= 0.5) {
      return {
        patternId: 'toggle',
        confidence: Math.min(confidence, 1),
        reason: reasons.join('；'),
        componentType: 'Toggle'
      }
    }

    return null
  }
}

/**
 * 进度条模式检测
 */
const progressBarPattern: UIPattern = {
  id: 'progress-bar',
  name: '进度条',
  componentType: 'ProgressBar',
  detect(node: IRNode): PatternMatch | null {
    if (node.nodeType !== 'container') return null

    let confidence = 0
    const reasons: string[] = []

    // 名称匹配
    const progressKeywords = ['progress', 'bar', 'loading', '进度', '加载']
    if (nameMatches(node.name, progressKeywords)) {
      confidence += 0.6
      reasons.push('名称包含进度条关键词')
    }

    // 检查是否有 fill/track 子节点
    const hasFill = node.children.some(child => 
      nameMatches(child.name, ['fill', 'bar', 'track', 'bg', '填充'])
    )
    if (hasFill) {
      confidence += 0.3
      reasons.push('包含填充/轨道子节点')
    }

    // 宽高比检查（进度条通常是扁平的）
    const aspectRatio = node.rect.w / node.rect.h
    if (aspectRatio >= 3) {
      confidence += 0.2
      reasons.push('宽高比符合进度条特征')
    }

    if (confidence >= 0.5) {
      return {
        patternId: 'progress-bar',
        confidence: Math.min(confidence, 1),
        reason: reasons.join('；'),
        componentType: 'ProgressBar'
      }
    }

    return null
  }
}

/**
 * 滑动条模式检测
 */
const sliderPattern: UIPattern = {
  id: 'slider',
  name: '滑动条',
  componentType: 'Slider',
  detect(node: IRNode): PatternMatch | null {
    if (node.nodeType !== 'container') return null

    let confidence = 0
    const reasons: string[] = []

    // 名称匹配
    const sliderKeywords = ['slider', 'seek', 'range', '滑块', '滑动']
    if (nameMatches(node.name, sliderKeywords)) {
      confidence += 0.6
      reasons.push('名称包含滑动条关键词')
    }

    // 检查是否有 thumb/handle 子节点
    const hasThumb = node.children.some(child => 
      nameMatches(child.name, ['thumb', 'handle', 'knob', '滑块', '手柄'])
    )
    if (hasThumb) {
      confidence += 0.4
      reasons.push('包含滑块子节点')
    }

    if (confidence >= 0.5) {
      return {
        patternId: 'slider',
        confidence: Math.min(confidence, 1),
        reason: reasons.join('；'),
        componentType: 'Slider'
      }
    }

    return null
  }
}

/**
 * 输入框模式检测
 */
const inputPattern: UIPattern = {
  id: 'input',
  name: '输入框',
  componentType: 'EditBox',
  detect(node: IRNode): PatternMatch | null {
    if (node.nodeType !== 'container') return null

    let confidence = 0
    const reasons: string[] = []

    // 名称匹配
    const inputKeywords = ['input', 'edit', 'text', 'field', '输入', '编辑']
    if (nameMatches(node.name, inputKeywords)) {
      confidence += 0.6
      reasons.push('名称包含输入框关键词')
    }

    // 检查是否有 placeholder 子节点
    const hasPlaceholder = node.children.some(child => 
      nameMatches(child.name, ['placeholder', 'hint', '提示'])
    )
    if (hasPlaceholder) {
      confidence += 0.3
      reasons.push('包含占位符子节点')
    }

    // 尺寸检查（输入框通常有一定宽度）
    if (node.rect.w >= 100 && node.rect.h >= 20 && node.rect.h <= 80) {
      confidence += 0.2
      reasons.push('尺寸符合输入框特征')
    }

    if (confidence >= 0.5) {
      return {
        patternId: 'input',
        confidence: Math.min(confidence, 1),
        reason: reasons.join('；'),
        componentType: 'EditBox'
      }
    }

    return null
  }
}

// 所有预定义模式
const allPatterns: UIPattern[] = [
  buttonPattern,
  iconTextPattern,
  scrollViewPattern,
  togglePattern,
  progressBarPattern,
  sliderPattern,
  inputPattern
]

// ============================================
// 语义分析引擎
// ============================================

/**
 * 分析单个节点的语义
 */
export function analyzeNodeSemantic(node: IRNode): SemanticAnalysisResult {
  const matches: PatternMatch[] = []

  for (const pattern of allPatterns) {
    const match = pattern.detect(node)
    if (match) {
      matches.push(match)
    }
  }

  // 按置信度排序
  matches.sort((a, b) => b.confidence - a.confidence)

  return {
    nodeId: node.id,
    originalName: node.originalName,
    matches,
    bestMatch: matches.length > 0 ? matches[0] : undefined
  }
}

/**
 * 分析整个文档的语义
 */
export function analyzeDocumentSemantic(doc: IRDocument): Map<string, SemanticAnalysisResult> {
  const results = new Map<string, SemanticAnalysisResult>()
  const allNodes = flattenIRNodes(doc.nodes)

  for (const node of allNodes) {
    const result = analyzeNodeSemantic(node)
    if (result.matches.length > 0) {
      results.set(node.id, result)
    }
  }

  return results
}

/**
 * 应用语义分析结果到 IR 节点
 */
export function applySemanticToNode(node: IRNode, result: SemanticAnalysisResult): IRNode {
  if (!result.bestMatch) return node

  const updated = cloneIRNode(node)
  updated.suggestedComponent = result.bestMatch.componentType
  updated.componentConfidence = result.bestMatch.confidence
  
  // 根据模式设置 nodeType
  switch (result.bestMatch.patternId) {
    case 'button':
      updated.nodeType = 'button'
      break
    case 'scroll-view':
      updated.nodeType = 'scroll'
      break
    case 'toggle':
      updated.nodeType = 'toggle'
      break
    case 'slider':
      updated.nodeType = 'slider'
      break
    case 'progress-bar':
      updated.nodeType = 'progress'
      break
    case 'input':
      updated.nodeType = 'input'
      break
  }

  // 添加标签
  if (!updated.tags.includes(result.bestMatch.patternId)) {
    updated.tags.push(result.bestMatch.patternId)
  }

  return updated
}

/**
 * 应用语义分析结果到整个文档
 */
export function applySemanticAnalysis(doc: IRDocument): IRDocument {
  const analysis = analyzeDocumentSemantic(doc)
  
  function processNodes(nodes: IRNode[]): IRNode[] {
    return nodes.map(node => {
      const result = analysis.get(node.id)
      let processed = result ? applySemanticToNode(node, result) : cloneIRNode(node)
      
      // 递归处理子节点
      if (processed.children.length > 0) {
        processed.children = processNodes(processed.children)
      }
      
      return processed
    })
  }

  return {
    ...doc,
    nodes: processNodes(doc.nodes),
    metadata: {
      ...doc.metadata,
      aiOptimized: true
    }
  }
}

/**
 * 获取所有可用的 UI 模式
 */
export function getAvailablePatterns(): UIPattern[] {
  return [...allPatterns]
}

/**
 * 注册自定义 UI 模式
 */
export function registerPattern(pattern: UIPattern): void {
  allPatterns.push(pattern)
}
