/**
 * Cocos Creator Prefab 相关类型定义
 * 
 * 基于 Cocos Creator 3.x Prefab 格式
 */

/**
 * Cocos Creator 节点基础结构
 */
export interface CocosNode {
  __type__: string
  _name: string
  _objFlags: number
  _parent: CocosReference | null
  _children: CocosReference[]
  _active: boolean
  _components: CocosReference[]
  _prefab: CocosReference | null
  _lpos: CocosVec3
  _lrot: CocosVec4
  _lscale: CocosVec3
  _mobility: number
  _layer: number
  _euler: CocosVec3
  _id: string
}

/**
 * Cocos Creator 引用
 */
export interface CocosReference {
  __id__: number
}

/**
 * Cocos Creator 3D 向量
 */
export interface CocosVec3 {
  __type__: 'cc.Vec3'
  x: number
  y: number
  z: number
}

/**
 * Cocos Creator 4D 向量（四元数）
 */
export interface CocosVec4 {
  __type__: 'cc.Quat'
  x: number
  y: number
  z: number
  w: number
}

/**
 * Cocos Creator 2D 尺寸
 */
export interface CocosSize {
  __type__: 'cc.Size'
  width: number
  height: number
}

/**
 * Cocos Creator 颜色
 */
export interface CocosColor {
  __type__: 'cc.Color'
  r: number
  g: number
  b: number
  a: number
}

/**
 * Cocos Creator UITransform 组件
 */
export interface CocosUITransform {
  __type__: 'cc.UITransform'
  _name: string
  _objFlags: number
  node: CocosReference
  _enabled: boolean
  _contentSize: CocosSize
  _anchorPoint: { x: number; y: number }
  _id: string
}

/**
 * Cocos Creator Sprite 组件
 */
export interface CocosSprite {
  __type__: 'cc.Sprite'
  _name: string
  _objFlags: number
  node: CocosReference
  _enabled: boolean
  _customMaterial: null
  _srcBlendFactor: number
  _dstBlendFactor: number
  _color: CocosColor
  _spriteFrame: CocosReference | null
  _type: number // 0: Simple, 1: Sliced, 2: Tiled, 3: Filled
  _fillType: number
  _sizeMode: number // 0: Custom, 1: Trimmed, 2: Raw
  _fillCenter: { x: number; y: number }
  _fillStart: number
  _fillRange: number
  _isTrimmedMode: boolean
  _useGrayscale: boolean
  _atlas: null
  _id: string
}

/**
 * Cocos Creator Label 组件
 */
export interface CocosLabel {
  __type__: 'cc.Label'
  _name: string
  _objFlags: number
  node: CocosReference
  _enabled: boolean
  _customMaterial: null
  _srcBlendFactor: number
  _dstBlendFactor: number
  _color: CocosColor
  _string: string
  _horizontalAlign: number // 0: Left, 1: Center, 2: Right
  _verticalAlign: number // 0: Top, 1: Center, 2: Bottom
  _actualFontSize: number
  _fontSize: number
  _fontFamily: string
  _lineHeight: number
  _overflow: number // 0: None, 1: Clamp, 2: Shrink, 3: ResizeHeight
  _enableWrapText: boolean
  _font: CocosReference | null
  _isSystemFontUsed: boolean
  _spacingX: number
  _isItalic: boolean
  _isBold: boolean
  _isUnderline: boolean
  _underlineHeight: number
  _cacheMode: number
  _id: string
}

/**
 * Cocos Creator Button 组件
 */
export interface CocosButton {
  __type__: 'cc.Button'
  _name: string
  _objFlags: number
  node: CocosReference
  _enabled: boolean
  _interactable: boolean
  _transition: number // 0: None, 1: Color, 2: Sprite, 3: Scale
  _normalColor: CocosColor
  _hoverColor: CocosColor
  _pressedColor: CocosColor
  _disabledColor: CocosColor
  _normalSprite: CocosReference | null
  _hoverSprite: CocosReference | null
  _pressedSprite: CocosReference | null
  _disabledSprite: CocosReference | null
  _duration: number
  _zoomScale: number
  _target: CocosReference | null
  _id: string
}

/**
 * Cocos Creator Widget 组件（自适应布局）
 */
export interface CocosWidget {
  __type__: 'cc.Widget'
  _name: string
  _objFlags: number
  node: CocosReference
  _enabled: boolean
  _alignFlags: number
  _target: CocosReference | null
  _left: number
  _right: number
  _top: number
  _bottom: number
  _horizontalCenter: number
  _verticalCenter: number
  _isAbsLeft: boolean
  _isAbsRight: boolean
  _isAbsTop: boolean
  _isAbsBottom: boolean
  _isAbsHorizontalCenter: boolean
  _isAbsVerticalCenter: boolean
  _originalWidth: number
  _originalHeight: number
  _alignMode: number // 0: OnlyOnce, 1: OnResize, 2: Always
  _lockFlags: number
  _id: string
}

/**
 * Cocos Creator Layout 组件
 */
export interface CocosLayout {
  __type__: 'cc.Layout'
  _name: string
  _objFlags: number
  node: CocosReference
  _enabled: boolean
  _resizeMode: number // 0: None, 1: Container, 2: Children
  _layoutType: number // 0: None, 1: Horizontal, 2: Vertical, 3: Grid
  _cellSize: CocosSize
  _startAxis: number
  _paddingLeft: number
  _paddingRight: number
  _paddingTop: number
  _paddingBottom: number
  _spacingX: number
  _spacingY: number
  _verticalDirection: number // 0: TopToBottom, 1: BottomToTop
  _horizontalDirection: number // 0: LeftToRight, 1: RightToLeft
  _constraint: number // 0: None, 1: FixedRow, 2: FixedCol
  _constraintNum: number
  _affectedByScale: boolean
  _id: string
}

/**
 * Cocos Creator Prefab 文件结构
 */
export interface CocosPrefab {
  __type__: 'cc.Prefab'
  _name: string
  _objFlags: number
  _native: string
  data: CocosReference
  optimizationPolicy: number
  persistent: boolean
  _id: string
}

/**
 * Prefab 数据数组（Cocos Creator 使用数组存储所有对象）
 */
export type PrefabDataArray = Array<
  | CocosPrefab
  | CocosNode
  | CocosUITransform
  | CocosSprite
  | CocosLabel
  | CocosButton
  | CocosWidget
  | CocosLayout
  | Record<string, unknown>
>

/**
 * 生成选项
 */
export interface PrefabGeneratorOptions {
  /** 是否包含 Widget 组件 */
  includeWidget: boolean
  /** 是否使用相对坐标 */
  useRelativePosition: boolean
  /** 图片资源前缀路径 */
  imagePathPrefix: string
  /** 默认图层 */
  defaultLayer: number
}
