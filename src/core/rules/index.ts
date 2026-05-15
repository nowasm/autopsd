/**
 * 规则引擎模块
 * 
 * 核心原则: "AI 负责理解与建议，代码负责确定性执行"
 */

// 类型导出
export type {
  Rule,
  RuleConfig,
  RuleResult,
  RuleContext,
  RulePriority,
  RuleEngineConfig,
  RuleEngineReport
} from './types'

// 规则引擎
export {
  RuleEngine,
  createRuleEngine,
  executeRules,
  previewRules
} from './engine'

// 预定义规则
export {
  // 具体规则
  singleChildFlattenRule,
  hiddenLayerRemoveRule,
  transparentLayerRemoveRule,
  tinyLayerRemoveRule,
  guideLayerRemoveRule,
  emptyContainerRemoveRule,
  copyNameCleanRule,
  deepNestingWarnRule,
  // 规则集合
  allRules,
  getRulesByPriority,
  getRuleById
} from './rules'
