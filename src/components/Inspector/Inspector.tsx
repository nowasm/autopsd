import { useMemo } from 'react'
import { 
  Box, 
  Type, 
  Image, 
  Folder, 
  Pentagon,
  Move,
  Maximize2,
  Eye,
  EyeOff,
  Palette,
  AlignLeft,
  AlignCenter,
  AlignRight
} from 'lucide-react'
import { usePsdStore, useSelectedLayers } from '../../store/psdStore'
import { useSettingsStore, type GameEngine, ENGINE_DISPLAY_NAMES } from '../../store/settingsStore'
import type { LayerInfo } from '../../core/psd/types'

// 不同引擎的坐标系信息
const ENGINE_COORDINATE_SYSTEMS: Record<GameEngine, {
  originLabel: string
  originPosition: 'top-left' | 'bottom-left'
  yDirection: 'down' | 'up'
}> = {
  unity: {
    originLabel: '左下角',
    originPosition: 'bottom-left',
    yDirection: 'up',
  },
  cocos: {
    originLabel: '左下角',
    originPosition: 'bottom-left',
    yDirection: 'up',
  },
  egret: {
    originLabel: '左上角',
    originPosition: 'top-left',
    yDirection: 'down',
  },
  laya: {
    originLabel: '左上角',
    originPosition: 'top-left',
    yDirection: 'down',
  },
  custom: {
    originLabel: '左上角',
    originPosition: 'top-left',
    yDirection: 'down',
  },
}

interface TextInfo {
  content: string
  fontFamily: string
  fontSize: number
  color: string
  alignment: 'left' | 'center' | 'right'
  lineHeight?: number
  letterSpacing?: number
}

/**
 * 从 ag-psd 图层中提取文字信息
 */
function extractTextInfo(layer: LayerInfo): TextInfo | null {
  if (layer.type !== 'text') return null
  
  const originalLayer = layer.originalLayer
  if (!originalLayer.text) return null
  
  const textData = originalLayer.text
  
  // 获取字体信息（可能在 style 或 styleRuns 中）
  let fontFamily = 'Unknown'
  let fontSize = 12
  let color = '#000000'
  let alignment: 'left' | 'center' | 'right' = 'left'
  
  // 尝试从 style 获取
  if (textData.style) {
    fontFamily = textData.style.font?.name || fontFamily
    fontSize = textData.style.fontSize || fontSize
    
    // 颜色处理
    if (textData.style.fillColor) {
      const fc = textData.style.fillColor
      if ('r' in fc && 'g' in fc && 'b' in fc) {
        color = rgbToHex(
          Math.round((fc.r as number) * 255),
          Math.round((fc.g as number) * 255),
          Math.round((fc.b as number) * 255)
        )
      }
    }
  }
  
  // 尝试从 styleRuns 获取（第一个样式）
  if (textData.styleRuns && textData.styleRuns.length > 0) {
    const firstStyle = textData.styleRuns[0].style
    if (firstStyle) {
      fontFamily = firstStyle.font?.name || fontFamily
      fontSize = firstStyle.fontSize || fontSize
      
      if (firstStyle.fillColor) {
        const fc = firstStyle.fillColor
        if ('r' in fc && 'g' in fc && 'b' in fc) {
          color = rgbToHex(
            Math.round((fc.r as number) * 255),
            Math.round((fc.g as number) * 255),
            Math.round((fc.b as number) * 255)
          )
        }
      }
    }
  }
  
  // 获取对齐方式
  if (textData.paragraphStyle) {
    const justification = textData.paragraphStyle.justification
    if (justification === 'center') alignment = 'center'
    else if (justification === 'right') alignment = 'right'
    else alignment = 'left'
  }
  
  return {
    content: textData.text || '',
    fontFamily,
    fontSize,
    color,
    alignment,
  }
}

function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map(x => {
    const hex = Math.max(0, Math.min(255, x)).toString(16)
    return hex.length === 1 ? '0' + hex : hex
  }).join('')
}

function getTypeIcon(type: LayerInfo['type']) {
  switch (type) {
    case 'group':
      return <Folder className="w-4 h-4 text-amber-400" />
    case 'text':
      return <Type className="w-4 h-4 text-blue-400" />
    case 'shape':
      return <Pentagon className="w-4 h-4 text-purple-400" />
    default:
      return <Image className="w-4 h-4 text-green-400" />
  }
}

function getTypeName(type: LayerInfo['type']): string {
  switch (type) {
    case 'group':
      return '组'
    case 'text':
      return '文本'
    case 'shape':
      return '形状'
    default:
      return '图层'
  }
}

interface PropertyRowProps {
  label: string
  value: React.ReactNode
  icon?: React.ReactNode
}

function PropertyRow({ label, value, icon }: PropertyRowProps) {
  return (
    <div className="flex items-center justify-between py-1.5 border-b border-canvas-700/30 last:border-b-0">
      <span className="text-xs text-canvas-400 flex items-center gap-1.5">
        {icon}
        {label}
      </span>
      <span className="text-xs text-canvas-200 font-mono">{value}</span>
    </div>
  )
}

interface PropertyGroupProps {
  title: string
  children: React.ReactNode
}

function PropertyGroup({ title, children }: PropertyGroupProps) {
  return (
    <div className="mb-4">
      <h4 className="text-xs font-semibold text-canvas-300 uppercase tracking-wider mb-2">
        {title}
      </h4>
      <div className="bg-canvas-800/50 rounded-lg p-2">
        {children}
      </div>
    </div>
  )
}

export function Inspector() {
  const document = usePsdStore((state) => state.document)
  const selectedLayers = useSelectedLayers()
  const selectedEngine = useSettingsStore((state) => state.selectedEngine)
  
  const coordSystem = ENGINE_COORDINATE_SYSTEMS[selectedEngine]
  
  // 计算转换后的坐标
  const transformedPosition = useMemo(() => {
    if (!document || selectedLayers.length === 0) return null
    
    const layer = selectedLayers[0]
    const docHeight = document.height
    
    // PSD 原始坐标是左上角原点，Y轴向下
    let x = layer.left
    let y = layer.top
    
    // 如果引擎使用左下角原点，需要转换Y坐标
    if (coordSystem.originPosition === 'bottom-left') {
      // 转换为左下角原点：Y = docHeight - (top + height)
      // 这样节点的锚点在左下角时的Y坐标
      y = docHeight - layer.bottom
    }
    
    return { x, y }
  }, [document, selectedLayers, coordSystem])
  
  // 提取文字信息
  const textInfo = useMemo(() => {
    if (selectedLayers.length !== 1) return null
    return extractTextInfo(selectedLayers[0])
  }, [selectedLayers])
  
  if (!document) {
    return (
      <div className="h-full flex items-center justify-center p-4">
        <p className="text-canvas-500 text-sm text-center">
          请先打开 PSD 文件
        </p>
      </div>
    )
  }
  
  if (selectedLayers.length === 0) {
    return (
      <div className="h-full flex flex-col">
        <div className="p-3 border-b border-canvas-700/50">
          <h3 className="text-sm font-semibold text-canvas-300">检视器</h3>
        </div>
        <div className="flex-1 flex items-center justify-center p-4">
          <p className="text-canvas-500 text-sm text-center">
            选择一个图层以查看属性
          </p>
        </div>
      </div>
    )
  }
  
  // 多选时显示汇总信息
  if (selectedLayers.length > 1) {
    // 计算多选的边界框
    let minLeft = Infinity, minTop = Infinity
    let maxRight = -Infinity, maxBottom = -Infinity
    
    for (const layer of selectedLayers) {
      minLeft = Math.min(minLeft, layer.left)
      minTop = Math.min(minTop, layer.top)
      maxRight = Math.max(maxRight, layer.right)
      maxBottom = Math.max(maxBottom, layer.bottom)
    }
    
    const totalWidth = maxRight - minLeft
    const totalHeight = maxBottom - minTop
    
    return (
      <div className="h-full flex flex-col">
        <div className="p-3 border-b border-canvas-700/50">
          <h3 className="text-sm font-semibold text-canvas-300">检视器</h3>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <PropertyGroup title="多选信息">
            <PropertyRow 
              label="选中数量" 
              value={`${selectedLayers.length} 个图层`} 
            />
            <PropertyRow 
              label="总边界宽度" 
              value={`${Math.round(totalWidth)} px`}
              icon={<Box className="w-3 h-3" />}
            />
            <PropertyRow 
              label="总边界高度" 
              value={`${Math.round(totalHeight)} px`}
              icon={<Box className="w-3 h-3" />}
            />
          </PropertyGroup>
        </div>
      </div>
    )
  }
  
  // 单选时显示详细信息
  const layer = selectedLayers[0]
  
  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="p-3 border-b border-canvas-700/50">
        <div className="flex items-center gap-2">
          {getTypeIcon(layer.type)}
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-canvas-200 truncate">
              {layer.name}
            </h3>
            <p className="text-xs text-canvas-500">{getTypeName(layer.type)}</p>
          </div>
          {layer.visible ? (
            <Eye className="w-4 h-4 text-canvas-400" />
          ) : (
            <EyeOff className="w-4 h-4 text-canvas-600" />
          )}
        </div>
      </div>
      
      {/* Properties */}
      <div className="flex-1 overflow-y-auto p-3">
        {/* 尺寸 */}
        <PropertyGroup title="尺寸">
          <PropertyRow 
            label="宽度" 
            value={`${Math.round(layer.width)} px`}
            icon={<Maximize2 className="w-3 h-3" />}
          />
          <PropertyRow 
            label="高度" 
            value={`${Math.round(layer.height)} px`}
            icon={<Maximize2 className="w-3 h-3" />}
          />
        </PropertyGroup>
        
        {/* 位置 */}
        <PropertyGroup title={`位置 (${ENGINE_DISPLAY_NAMES[selectedEngine]})`}>
          <div className="text-[10px] text-canvas-500 mb-2 flex items-center gap-1">
            <span className="inline-block w-2 h-2 rounded-full bg-cyber-400/50" />
            原点: {coordSystem.originLabel}，Y轴{coordSystem.yDirection === 'up' ? '向上' : '向下'}
          </div>
          <PropertyRow 
            label="X" 
            value={transformedPosition ? `${Math.round(transformedPosition.x)} px` : '-'}
            icon={<Move className="w-3 h-3" />}
          />
          <PropertyRow 
            label="Y" 
            value={transformedPosition ? `${Math.round(transformedPosition.y)} px` : '-'}
            icon={<Move className="w-3 h-3" />}
          />
          <div className="mt-2 pt-2 border-t border-canvas-700/30">
            <div className="text-[10px] text-canvas-500 mb-1">原始坐标 (PSD)</div>
            <div className="flex gap-4 text-[10px] font-mono text-canvas-400">
              <span>L: {Math.round(layer.left)}</span>
              <span>T: {Math.round(layer.top)}</span>
              <span>R: {Math.round(layer.right)}</span>
              <span>B: {Math.round(layer.bottom)}</span>
            </div>
          </div>
        </PropertyGroup>
        
        {/* 显示属性 */}
        <PropertyGroup title="显示">
          <PropertyRow 
            label="可见性" 
            value={layer.visible ? '可见' : '隐藏'}
            icon={layer.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
          />
          <PropertyRow 
            label="不透明度" 
            value={`${Math.round(layer.opacity * 100)}%`}
          />
          <PropertyRow 
            label="混合模式" 
            value={layer.blendMode}
          />
        </PropertyGroup>
        
        {/* 文字属性（仅文字图层显示） */}
        {textInfo && (
          <PropertyGroup title="文字">
            <PropertyRow 
              label="内容" 
              value={
                <span className="max-w-[120px] truncate block" title={textInfo.content}>
                  {textInfo.content || '(空)'}
                </span>
              }
              icon={<Type className="w-3 h-3" />}
            />
            <PropertyRow 
              label="字体" 
              value={
                <span className="max-w-[100px] truncate block" title={textInfo.fontFamily}>
                  {textInfo.fontFamily}
                </span>
              }
            />
            <PropertyRow 
              label="字号" 
              value={`${Math.round(textInfo.fontSize)} px`}
            />
            <PropertyRow 
              label="颜色" 
              value={
                <span className="flex items-center gap-1.5">
                  <span 
                    className="w-3 h-3 rounded border border-canvas-600"
                    style={{ backgroundColor: textInfo.color }}
                  />
                  <span>{textInfo.color.toUpperCase()}</span>
                </span>
              }
              icon={<Palette className="w-3 h-3" />}
            />
            <PropertyRow 
              label="对齐" 
              value={
                <span className="flex items-center gap-1">
                  {textInfo.alignment === 'left' && <AlignLeft className="w-3 h-3" />}
                  {textInfo.alignment === 'center' && <AlignCenter className="w-3 h-3" />}
                  {textInfo.alignment === 'right' && <AlignRight className="w-3 h-3" />}
                  {textInfo.alignment === 'left' ? '左对齐' : 
                   textInfo.alignment === 'center' ? '居中' : '右对齐'}
                </span>
              }
            />
          </PropertyGroup>
        )}
        
        {/* 路径信息 */}
        <PropertyGroup title="层级">
          <div className="text-xs text-canvas-400 font-mono break-all">
            {layer.path}
          </div>
        </PropertyGroup>
      </div>
    </div>
  )
}
