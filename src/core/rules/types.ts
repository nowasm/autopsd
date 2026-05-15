/**
 * 规则引擎类型定义
 * 
 * 核心原则: "AI 负责理解与建议，代码负责确定性执行"
 */

import type { IRNode, IRDocument } from '../psd/types'

/**
 * 规则执行结果
 */
export interface RuleResult {
  /** 规则是否被触发 */
  triggered: boolean
  /** 受影响的节点ID列表 */
  affectedNodes: string[]
  /** 执行的操作描述 */
  description: string
  /** 操作详情 */
  details?: Record<string, unknown>
}

/**
 * 规则优先级
 */
export type RulePriority = 'critical' | 'high' | 'medium' | 'low'

/**
 * 规则配置
 */
export interface RuleConfig {
  /** 规则是否启用 */
  enabled: boolean
  /** 规则特定参数 */
  params?: Record<string, unknown>
}

/**
 * 规则定义
 */
export interface Rule {
  /** 规则唯一标识 */
  id: string
  /** 规则名称 */
  name: string
  /** 规则描述 */
  description: string
  /** 优先级 */
  priority: RulePriority
  /** 
   * 检查规则是否适用于节点
   * @returns true 表示规则适用，需要执行转换
   */
  check: (node: IRNode, parent?: IRNode, doc?: IRDocument) => boolean
  /**
   * 执行规则转换
   * @returns 转换后的节点（可能返回 null 表示删除节点）
   */
  transform: (node: IRNode, parent?: IRNode, doc?: IRDocument) => IRNode | null
  /** 默认配置 */
  defaultConfig: RuleConfig
}

/**
 * 规则执行上下文
 */
export interface RuleContext {
  /** 当前文档 */
  document: IRDocument
  /** 已启用的规则配置 */
  ruleConfigs: Map<string, RuleConfig>
  /** 执行结果列表 */
  results: RuleResult[]
}

/**
 * 规则引擎配置
 */
export interface RuleEngineConfig {
  /** 是否启用严格模式（所有规则必须通过） */
  strictMode: boolean
  /** 最大迭代次数（防止无限循环） */
  maxIterations: number
  /** 规则配置覆盖 */
  ruleOverrides: Map<string, Partial<RuleConfig>>
}

/**
 * 规则引擎执行报告
 */
export interface RuleEngineReport {
  /** 原始节点数 */
  originalNodeCount: number
  /** 处理后节点数 */
  finalNodeCount: number
  /** 执行的规则数 */
  rulesExecuted: number
  /** 迭代次数 */
  iterations: number
  /** 执行时间(ms) */
  executionTime: number
  /** 详细结果 */
  results: RuleResult[]
}
