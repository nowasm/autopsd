/**
 * Cocos Creator 导出模块
 * 
 * 将 IR 转换为 Cocos Creator Prefab 格式
 */

// 类型导出
export type {
  CocosNode,
  CocosReference,
  CocosVec3,
  CocosVec4,
  CocosSize,
  CocosColor,
  CocosUITransform,
  CocosSprite,
  CocosLabel,
  CocosButton,
  CocosWidget,
  CocosLayout,
  CocosPrefab,
  PrefabDataArray,
  PrefabGeneratorOptions
} from './types'

// 生成器
export {
  generateCocosPrefab,
  prefabToJson,
  generatePrefabFile
} from './generator'
