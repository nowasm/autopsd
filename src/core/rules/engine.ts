/**
 * 规则引擎
 * 
 * 执行确定性规则，对 IR 进行结构优化
 * 核心原则: "AI 负责理解与建议，代码负责确定性执行"
 */

import type { IRNode, IRDocument } from '../psd/types'
import type { 
  Rule, 
  RuleConfig, 
  RuleResult, 
  RuleEngineConfig, 
  RuleEngineReport,
  RuleContext 
} from './types'
import { allRules, getRulesByPriority } from './rules'
import { cloneIRDocument, countIRNodes } from '../ir/converter'

/**
 * 默认规则引擎配置
 */
const defaultEngineConfig: RuleEngineConfig = {
  strictMode: false,
  maxIterations: 10,
  ruleOverrides: new Map()
}

/**
 * 规则引擎类
 */
export class RuleEngine {
  private config: RuleEngineConfig
  private rules: Rule[]
  private ruleConfigs: Map<string, RuleConfig>

  constructor(config: Partial<RuleEngineConfig> = {}) {
    this.config = { ...defaultEngineConfig, ...config }
    this.rules = getRulesByPriority()
    this.ruleConfigs = new Map()
    
    // 初始化规则配置
    for (const rule of this.rules) {
      let ruleConfig = { ...rule.defaultConfig }
      
      // 应用覆盖配置
      const override = this.config.ruleOverrides.get(rule.id)
      if (override) {
        ruleConfig = { ...ruleConfig, ...override }
      }
      
      this.ruleConfigs.set(rule.id, ruleConfig)
    }
  }

  /**
   * 启用/禁用规则
   */
  setRuleEnabled(ruleId: string, enabled: boolean): void {
    const config = this.ruleConfigs.get(ruleId)
    if (config) {
      config.enabled = enabled
    }
  }

  /**
   * 获取所有规则及其配置
   */
  getRulesWithConfig(): Array<{ rule: Rule; config: RuleConfig }> {
    return this.rules.map(rule => ({
      rule,
      config: this.ruleConfigs.get(rule.id) || rule.defaultConfig
    }))
  }

  /**
   * 执行规则引擎
   */
  execute(document: IRDocument): { document: IRDocument; report: RuleEngineReport } {
    const startTime = performance.now()
    let workingDoc = cloneIRDocument(document)
    const originalNodeCount = countIRNodes(workingDoc.nodes)
    const results: RuleResult[] = []
    let iterations = 0
    let hasChanges = true

    // 迭代执行规则，直到没有变化或达到最大迭代次数
    while (hasChanges && iterations < this.config.maxIterations) {
      hasChanges = false
      iterations++

      for (const rule of this.rules) {
        const config = this.ruleConfigs.get(rule.id)
        if (!config?.enabled) continue

        const result = this.executeRule(rule, workingDoc)
        if (result.triggered) {
          results.push(result)
          hasChanges = true
        }
      }
    }

    // 更新元数据
    workingDoc.metadata.aiOptimized = false // 规则引擎不是 AI

    const endTime = performance.now()

    return {
      document: workingDoc,
      report: {
        originalNodeCount,
        finalNodeCount: countIRNodes(workingDoc.nodes),
        rulesExecuted: results.length,
        iterations,
        executionTime: endTime - startTime,
        results
      }
    }
  }

  /**
   * 执行单个规则
   */
  private executeRule(rule: Rule, doc: IRDocument): RuleResult {
    const affectedNodes: string[] = []
    let triggered = false

    // 递归处理节点树
    const processNodes = (nodes: IRNode[], parent?: IRNode): IRNode[] => {
      const result: IRNode[] = []

      for (const node of nodes) {
        // 先递归处理子节点
        if (node.children.length > 0) {
          node.children = processNodes(node.children, node)
        }

        // 检查规则是否适用
        if (rule.check(node, parent, doc)) {
          triggered = true
          affectedNodes.push(node.id)

          const transformed = rule.transform(node, parent, doc)
          
          if (transformed === null) {
            // 节点被删除，不添加到结果
            continue
          } else {
            // 节点被转换
            result.push(transformed)
          }
        } else {
          result.push(node)
        }
      }

      return result
    }

    doc.nodes = processNodes(doc.nodes)

    return {
      triggered,
      affectedNodes,
      description: triggered 
        ? `规则 "${rule.name}" 影响了 ${affectedNodes.length} 个节点`
        : `规则 "${rule.name}" 未触发`
    }
  }
}

/**
 * 创建规则引擎实例
 */
export function createRuleEngine(config?: Partial<RuleEngineConfig>): RuleEngine {
  return new RuleEngine(config)
}

/**
 * 使用默认配置执行规则
 */
export function executeRules(document: IRDocument): { 
  document: IRDocument
  report: RuleEngineReport 
} {
  const engine = createRuleEngine()
  return engine.execute(document)
}

/**
 * 预览规则效果（不实际执行转换）
 */
export function previewRules(document: IRDocument): Map<string, string[]> {
  const preview = new Map<string, string[]>()
  
  const checkNodes = (nodes: IRNode[], parent?: IRNode) => {
    for (const node of nodes) {
      for (const rule of allRules) {
        if (rule.check(node, parent, document)) {
          const affected = preview.get(rule.id) || []
          affected.push(node.id)
          preview.set(rule.id, affected)
        }
      }
      
      if (node.children.length > 0) {
        checkNodes(node.children, node)
      }
    }
  }
  
  checkNodes(document.nodes)
  return preview
}
