/**
 * IR (Intermediate Representation) 模块
 * 
 * 提供 PSD → IR → Cocos Prefab 的转换能力
 */

export {
  // 核心转换函数
  layerToIRNode,
  psdToIRDocument,
  
  // 查询和遍历
  flattenIRNodes,
  findIRNodeById,
  findIRNodesByName,
  countIRNodes,
  getNodeTypeStats,
  
  // 工具函数
  irNodesToTextTree,
  cloneIRNode,
  cloneIRDocument,
} from './converter'
