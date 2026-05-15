/**
 * Cocos Creator Prefab 生成器
 * 
 * 将 IRDocument 转换为 Cocos Creator 3.x Prefab JSON 格式
 */

import type { IRNode, IRDocument, CocosComponentType } from '../../psd/types'
import type {
  CocosNode,
  CocosReference,
  CocosUITransform,
  CocosSprite,
  CocosLabel,
  CocosButton,
  CocosWidget,
  CocosPrefab,
  PrefabDataArray,
  PrefabGeneratorOptions,
  CocosVec3,
  CocosVec4,
  CocosSize,
  CocosColor
} from './types'

// 默认生成选项
const defaultOptions: PrefabGeneratorOptions = {
  includeWidget: true,
  useRelativePosition: true,
  imagePathPrefix: 'db://assets/textures/',
  defaultLayer: 1 << 25 // UI_2D layer
}

// 对象 ID 计数器
let objectIdCounter = 0

// 生成唯一 ID
function generateId(): string {
  return `${++objectIdCounter}`
}

// 重置 ID 计数器
function resetIdCounter(): void {
  objectIdCounter = 0
}

// 创建引用
function ref(id: number): CocosReference {
  return { __id__: id }
}

// 创建 Vec3
function vec3(x: number, y: number, z = 0): CocosVec3 {
  return { __type__: 'cc.Vec3', x, y, z }
}

// 创建 Quat（默认无旋转）
function quat(): CocosVec4 {
  return { __type__: 'cc.Quat', x: 0, y: 0, z: 0, w: 1 }
}

// 创建 Size
function size(width: number, height: number): CocosSize {
  return { __type__: 'cc.Size', width, height }
}

// 创建 Color
function color(r: number, g: number, b: number, a = 255): CocosColor {
  return { __type__: 'cc.Color', r, g, b, a }
}

// 解析颜色字符串
function parseColor(colorStr?: string): CocosColor {
  if (!colorStr) {
    return color(255, 255, 255, 255)
  }
  
  // 尝试解析 rgba 格式
  const rgbaMatch = colorStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/)
  if (rgbaMatch) {
    return color(
      parseInt(rgbaMatch[1]),
      parseInt(rgbaMatch[2]),
      parseInt(rgbaMatch[3]),
      Math.round((parseFloat(rgbaMatch[4] || '1')) * 255)
    )
  }
  
  return color(255, 255, 255, 255)
}

/**
 * 创建 Cocos 节点
 */
function createNode(
  name: string,
  parentRef: CocosReference | null,
  position: { x: number; y: number },
  options: PrefabGeneratorOptions
): CocosNode {
  return {
    __type__: 'cc.Node',
    _name: name,
    _objFlags: 0,
    _parent: parentRef,
    _children: [],
    _active: true,
    _components: [],
    _prefab: null,
    _lpos: vec3(position.x, position.y, 0),
    _lrot: quat(),
    _lscale: vec3(1, 1, 1),
    _mobility: 0,
    _layer: options.defaultLayer,
    _euler: vec3(0, 0, 0),
    _id: generateId()
  }
}

/**
 * 创建 UITransform 组件
 */
function createUITransform(
  nodeRef: CocosReference,
  contentSize: { width: number; height: number },
  anchor: [number, number]
): CocosUITransform {
  return {
    __type__: 'cc.UITransform',
    _name: '',
    _objFlags: 0,
    node: nodeRef,
    _enabled: true,
    _contentSize: size(contentSize.width, contentSize.height),
    _anchorPoint: { x: anchor[0], y: anchor[1] },
    _id: generateId()
  }
}

/**
 * 创建 Sprite 组件
 */
function createSprite(
  nodeRef: CocosReference,
  opacity: number
): CocosSprite {
  const alphaValue = Math.round(opacity * 255)
  return {
    __type__: 'cc.Sprite',
    _name: '',
    _objFlags: 0,
    node: nodeRef,
    _enabled: true,
    _customMaterial: null,
    _srcBlendFactor: 2,
    _dstBlendFactor: 4,
    _color: color(255, 255, 255, alphaValue),
    _spriteFrame: null, // 需要后续绑定资源
    _type: 0, // Simple
    _fillType: 0,
    _sizeMode: 0, // Custom
    _fillCenter: { x: 0, y: 0 },
    _fillStart: 0,
    _fillRange: 0,
    _isTrimmedMode: true,
    _useGrayscale: false,
    _atlas: null,
    _id: generateId()
  }
}

/**
 * 创建 Label 组件
 */
function createLabel(
  nodeRef: CocosReference,
  text: string,
  fontSize: number,
  fontColor: CocosColor,
  align: 'left' | 'center' | 'right' = 'center'
): CocosLabel {
  const horizontalAlign = align === 'left' ? 0 : align === 'right' ? 2 : 1
  
  return {
    __type__: 'cc.Label',
    _name: '',
    _objFlags: 0,
    node: nodeRef,
    _enabled: true,
    _customMaterial: null,
    _srcBlendFactor: 2,
    _dstBlendFactor: 4,
    _color: fontColor,
    _string: text,
    _horizontalAlign: horizontalAlign,
    _verticalAlign: 1, // Center
    _actualFontSize: fontSize,
    _fontSize: fontSize,
    _fontFamily: 'Arial',
    _lineHeight: fontSize * 1.2,
    _overflow: 0, // None
    _enableWrapText: true,
    _font: null,
    _isSystemFontUsed: true,
    _spacingX: 0,
    _isItalic: false,
    _isBold: false,
    _isUnderline: false,
    _underlineHeight: 2,
    _cacheMode: 0,
    _id: generateId()
  }
}

/**
 * 创建 Button 组件
 */
function createButton(nodeRef: CocosReference): CocosButton {
  return {
    __type__: 'cc.Button',
    _name: '',
    _objFlags: 0,
    node: nodeRef,
    _enabled: true,
    _interactable: true,
    _transition: 3, // Scale
    _normalColor: color(255, 255, 255, 255),
    _hoverColor: color(255, 255, 255, 255),
    _pressedColor: color(200, 200, 200, 255),
    _disabledColor: color(120, 120, 120, 200),
    _normalSprite: null,
    _hoverSprite: null,
    _pressedSprite: null,
    _disabledSprite: null,
    _duration: 0.1,
    _zoomScale: 1.1,
    _target: nodeRef,
    _id: generateId()
  }
}

/**
 * 创建 Widget 组件
 */
function createWidget(
  nodeRef: CocosReference,
  anchor: [number, number],
  rect: { x: number; y: number; w: number; h: number },
  parentSize: { width: number; height: number }
): CocosWidget {
  // 根据锚点计算对齐方式
  let alignFlags = 0
  const left = rect.x
  const right = parentSize.width - rect.x - rect.w
  const top = parentSize.height - rect.y - rect.h
  const bottom = rect.y

  // 简单的对齐策略
  if (anchor[0] === 0) alignFlags |= 1 // LEFT
  if (anchor[0] === 1) alignFlags |= 2 // RIGHT
  if (anchor[1] === 1) alignFlags |= 4 // TOP
  if (anchor[1] === 0) alignFlags |= 8 // BOTTOM

  return {
    __type__: 'cc.Widget',
    _name: '',
    _objFlags: 0,
    node: nodeRef,
    _enabled: true,
    _alignFlags: alignFlags,
    _target: null,
    _left: left,
    _right: right,
    _top: top,
    _bottom: bottom,
    _horizontalCenter: 0,
    _verticalCenter: 0,
    _isAbsLeft: true,
    _isAbsRight: true,
    _isAbsTop: true,
    _isAbsBottom: true,
    _isAbsHorizontalCenter: true,
    _isAbsVerticalCenter: true,
    _originalWidth: rect.w,
    _originalHeight: rect.h,
    _alignMode: 1, // OnResize
    _lockFlags: 0,
    _id: generateId()
  }
}

/**
 * 根据 IRNode 类型获取需要的组件
 */
function getComponentsForNodeType(nodeType: CocosComponentType): string[] {
  switch (nodeType) {
    case 'Sprite':
      return ['cc.UITransform', 'cc.Sprite']
    case 'Label':
      return ['cc.UITransform', 'cc.Label']
    case 'Button':
      return ['cc.UITransform', 'cc.Sprite', 'cc.Button']
    case 'ScrollView':
      return ['cc.UITransform', 'cc.ScrollView']
    case 'EditBox':
      return ['cc.UITransform', 'cc.EditBox']
    case 'Toggle':
      return ['cc.UITransform', 'cc.Toggle']
    case 'ProgressBar':
      return ['cc.UITransform', 'cc.ProgressBar']
    case 'Slider':
      return ['cc.UITransform', 'cc.Slider']
    case 'Mask':
      return ['cc.UITransform', 'cc.Mask']
    case 'RichText':
      return ['cc.UITransform', 'cc.RichText']
    case 'Layout':
      return ['cc.UITransform', 'cc.Layout']
    case 'Widget':
      return ['cc.UITransform', 'cc.Widget']
    case 'Node':
    default:
      return ['cc.UITransform']
  }
}

/**
 * 处理 IR 节点，生成 Cocos 数据
 */
function processIRNode(
  irNode: IRNode,
  parentIndex: number | null,
  dataArray: PrefabDataArray,
  options: PrefabGeneratorOptions,
  parentSize: { width: number; height: number }
): number {
  // 计算节点位置（Cocos 使用中心点坐标）
  let posX = irNode.rect.x + irNode.rect.w * irNode.anchor[0]
  let posY = irNode.rect.y + irNode.rect.h * irNode.anchor[1]

  // 如果使用相对坐标，需要转换
  if (options.useRelativePosition && parentIndex !== null) {
    // 转换为相对于父节点中心的坐标
    posX = posX - parentSize.width / 2
    posY = parentSize.height / 2 - posY // Cocos Y 轴向上
  }

  // 创建节点
  const nodeIndex = dataArray.length
  const nodeRef = ref(nodeIndex)
  const parentRef = parentIndex !== null ? ref(parentIndex) : null
  
  const node = createNode(irNode.name, parentRef, { x: posX, y: posY }, options)
  dataArray.push(node)

  // 创建 UITransform 组件
  const uiTransformIndex = dataArray.length
  const uiTransform = createUITransform(
    nodeRef,
    { width: irNode.rect.w, height: irNode.rect.h },
    irNode.anchor
  )
  dataArray.push(uiTransform)
  node._components.push(ref(uiTransformIndex))

  // 根据节点类型创建其他组件
  const componentType = irNode.suggestedComponent || 'Node'
  
  if (componentType === 'Sprite' || irNode.nodeType === 'image') {
    const spriteIndex = dataArray.length
    const sprite = createSprite(nodeRef, irNode.opacity)
    dataArray.push(sprite)
    node._components.push(ref(spriteIndex))
  }
  
  if (componentType === 'Label' || irNode.nodeType === 'text') {
    const labelIndex = dataArray.length
    const label = createLabel(
      nodeRef,
      irNode.textContent || irNode.name,
      irNode.textStyle?.fontSize || 24,
      parseColor(irNode.textStyle?.color),
      irNode.textStyle?.align || 'center'
    )
    dataArray.push(label)
    node._components.push(ref(labelIndex))
  }
  
  if (componentType === 'Button' || irNode.nodeType === 'button') {
    const buttonIndex = dataArray.length
    const button = createButton(nodeRef)
    dataArray.push(button)
    node._components.push(ref(buttonIndex))
  }

  // 添加 Widget 组件
  if (options.includeWidget) {
    const widgetIndex = dataArray.length
    const widget = createWidget(nodeRef, irNode.anchor, irNode.rect, parentSize)
    dataArray.push(widget)
    node._components.push(ref(widgetIndex))
  }

  // 递归处理子节点
  const childSize = { width: irNode.rect.w, height: irNode.rect.h }
  for (const child of irNode.children) {
    const childIndex = processIRNode(child, nodeIndex, dataArray, options, childSize)
    node._children.push(ref(childIndex))
  }

  return nodeIndex
}

/**
 * 生成 Cocos Creator Prefab JSON
 */
export function generateCocosPrefab(
  irDoc: IRDocument,
  options: Partial<PrefabGeneratorOptions> = {}
): PrefabDataArray {
  resetIdCounter()
  const mergedOptions = { ...defaultOptions, ...options }
  const dataArray: PrefabDataArray = []

  // 创建根节点
  const rootName = irDoc.fileName.replace(/\.psd$/i, '')
  const rootIndex = 0
  const rootRef = ref(rootIndex)
  
  const rootNode = createNode(rootName, null, { x: 0, y: 0 }, mergedOptions)
  dataArray.push(rootNode)

  // 创建根节点的 UITransform
  const rootUITransformIndex = dataArray.length
  const rootUITransform = createUITransform(
    rootRef,
    { width: irDoc.width, height: irDoc.height },
    [0.5, 0.5]
  )
  dataArray.push(rootUITransform)
  rootNode._components.push(ref(rootUITransformIndex))

  // 处理所有顶级 IR 节点
  const docSize = { width: irDoc.width, height: irDoc.height }
  for (const irNode of irDoc.nodes) {
    const childIndex = processIRNode(irNode, rootIndex, dataArray, mergedOptions, docSize)
    rootNode._children.push(ref(childIndex))
  }

  // 创建 Prefab 对象（放在数组最后）
  const prefab: CocosPrefab = {
    __type__: 'cc.Prefab',
    _name: rootName,
    _objFlags: 0,
    _native: '',
    data: rootRef,
    optimizationPolicy: 0,
    persistent: false,
    _id: generateId()
  }
  
  // Prefab 对象需要放在数组开头
  dataArray.unshift(prefab)
  
  // 更新所有引用的索引（因为 prefab 插入到了开头）
  for (let i = 1; i < dataArray.length; i++) {
    const obj = dataArray[i] as Record<string, unknown>
    updateReferences(obj, 1)
  }
  
  // 更新 prefab 的 data 引用
  prefab.data = ref(1)

  return dataArray
}

/**
 * 更新对象中的所有引用（增加偏移量）
 */
function updateReferences(obj: Record<string, unknown>, offset: number): void {
  for (const key of Object.keys(obj)) {
    const value = obj[key]
    if (value && typeof value === 'object') {
      if ('__id__' in value && typeof (value as { __id__: number }).__id__ === 'number') {
        (value as { __id__: number }).__id__ += offset
      } else if (Array.isArray(value)) {
        for (const item of value) {
          if (item && typeof item === 'object') {
            updateReferences(item as Record<string, unknown>, offset)
          }
        }
      } else {
        updateReferences(value as Record<string, unknown>, offset)
      }
    }
  }
}

/**
 * 将 Prefab 数据导出为 JSON 字符串
 */
export function prefabToJson(prefabData: PrefabDataArray, pretty = true): string {
  return JSON.stringify(prefabData, null, pretty ? 2 : undefined)
}

/**
 * 生成 Prefab 文件内容
 */
export function generatePrefabFile(
  irDoc: IRDocument,
  options: Partial<PrefabGeneratorOptions> = {}
): { fileName: string; content: string } {
  const prefabData = generateCocosPrefab(irDoc, options)
  const fileName = irDoc.fileName.replace(/\.psd$/i, '.prefab')
  const content = prefabToJson(prefabData)
  
  return { fileName, content }
}
