import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { ZoomIn, ZoomOut, Maximize2, Move, RotateCcw } from 'lucide-react'
import { usePsdStore, useSelectedLayers } from '../../store/psdStore'
import { generateCompositeImageWithVisibility, isLayerEffectivelyVisible } from '../../core/psd/parser'

export function PSDPreview() {
  const document = usePsdStore((state) => state.document)
  const selectedLayers = useSelectedLayers()
  const [scale, setScale] = useState(1)
  const [position, setPosition] = useState({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 })
  const containerRef = useRef<HTMLDivElement>(null)
  // 跟踪当前加载的文档ID，用于判断是否需要重新适配视图
  const loadedDocumentRef = useRef<string | null>(null)

  // 获取显示尺寸和坐标缩放比例
  // 使用 compositeImageSize（如果存在），否则使用文档尺寸
  const displaySize = useMemo(() => {
    if (!document) return { width: 0, height: 0 }
    return document.compositeImageSize ?? { width: document.width, height: document.height }
  }, [document])

  // 计算文档坐标到显示坐标的缩放比例
  const coordScale = useMemo(() => {
    if (!document) return { x: 1, y: 1 }
    return {
      x: displaySize.width / document.width,
      y: displaySize.height / document.height,
    }
  }, [document, displaySize])

  // 生成图层可见性状态的字符串，用于useMemo依赖
  const visibilityKey = useMemo(() => {
    if (!document) return ''
    const doc = document // 创建局部变量以帮助 TypeScript 推断
    // 递归收集所有图层的可见性状态
    function collectVisibility(layers: typeof doc.layers): string {
      return layers.map(layer => {
        const children = layer.children ? collectVisibility(layer.children) : ''
        return `${layer.id}:${layer.visible ? '1' : '0'}${children ? `[${children}]` : ''}`
      }).join(',')
    }
    return collectVisibility(doc.layers)
  }, [document])

  // 根据图层可见性动态生成composite image
  const compositeImage = useMemo(() => {
    if (!document) return null
    
    // 如果没有原始composite image，返回null
    if (!document.compositeImage) {
      return null
    }
    
    try {
      const generated = generateCompositeImageWithVisibility(document)
      // 如果生成失败或返回undefined，使用原始composite image
      return generated || document.compositeImage
    } catch (error) {
      console.error('Failed to generate composite image:', error)
      // 出错时回退到原始composite image
      return document.compositeImage
    }
  }, [document, visibilityKey])

  // Fit to container on document load (only when a new document is loaded)
  useEffect(() => {
    if (document && containerRef.current && displaySize.width > 0 && displaySize.height > 0) {
      // 使用文件名作为文档标识符，只在加载新文档时重新适配
      const docId = document.fileName
      if (loadedDocumentRef.current === docId) {
        // 同一文档，不重新适配（例如图层可见性变化）
        return
      }
      loadedDocumentRef.current = docId

      const container = containerRef.current
      const containerWidth = container.clientWidth - 80
      const containerHeight = container.clientHeight - 80

      const scaleX = containerWidth / displaySize.width
      const scaleY = containerHeight / displaySize.height
      const fitScale = Math.min(scaleX, scaleY, 1)

      setScale(fitScale)
      setPosition({ x: 0, y: 0 })
    }
  }, [document, displaySize])

  const handleZoomIn = () => {
    setScale((s) => Math.min(s * 1.25, 5))
  }

  const handleZoomOut = () => {
    setScale((s) => Math.max(s / 1.25, 0.1))
  }

  const handleFit = () => {
    if (document && containerRef.current && displaySize.width > 0 && displaySize.height > 0) {
      const container = containerRef.current
      const containerWidth = container.clientWidth - 80
      const containerHeight = container.clientHeight - 80

      const scaleX = containerWidth / displaySize.width
      const scaleY = containerHeight / displaySize.height
      const fitScale = Math.min(scaleX, scaleY, 1)

      setScale(fitScale)
      setPosition({ x: 0, y: 0 })
    }
  }

  const handleReset = () => {
    setScale(1)
    setPosition({ x: 0, y: 0 })
  }

  const handleWheel = useCallback((e: WheelEvent) => {
    if (!document || !containerRef.current) return
    
    e.preventDefault()
    
    // 计算缩放因子
    const zoomFactor = 0.1
    const delta = e.deltaY > 0 ? 1 - zoomFactor : 1 + zoomFactor
    
    // 获取容器和鼠标位置
    const container = containerRef.current
    const rect = container.getBoundingClientRect()
    const mouseX = e.clientX - rect.left
    const mouseY = e.clientY - rect.top
    
    // 计算相对于容器中心的位置
    const containerCenterX = rect.width / 2
    const containerCenterY = rect.height / 2
    
    // 计算当前鼠标位置相对于画布的位置
    const relativeX = (mouseX - containerCenterX - position.x) / scale
    const relativeY = (mouseY - containerCenterY - position.y) / scale
    
    // 计算新的缩放值
    const newScale = Math.min(Math.max(scale * delta, 0.1), 5)
    
    // 计算新的位置，使鼠标指向的点保持不变
    const newPositionX = mouseX - containerCenterX - relativeX * newScale
    const newPositionY = mouseY - containerCenterY - relativeY * newScale
    
    setScale(newScale)
    setPosition({ x: newPositionX, y: newPositionY })
  }, [document, scale, position])

  // Use native event listener for wheel to allow preventDefault
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    container.addEventListener('wheel', handleWheel, { passive: false })

    return () => {
      container.removeEventListener('wheel', handleWheel)
    }
  }, [handleWheel])

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 0) {
      setIsDragging(true)
      setDragStart({ x: e.clientX - position.x, y: e.clientY - position.y })
    }
  }

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging) {
      setPosition({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y,
      })
    }
  }

  const handleMouseUp = () => {
    setIsDragging(false)
  }

  if (!document) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <div className="w-24 h-24 mx-auto mb-6 rounded-2xl bg-gradient-to-br from-canvas-800 to-canvas-900 border border-canvas-700/50 flex items-center justify-center">
            <Move className="w-10 h-10 text-canvas-600" />
          </div>
          <p className="text-canvas-400 text-lg mb-2">拖放 PSD 文件到这里</p>
          <p className="text-canvas-600 text-sm">或点击左下角选择文件</p>
        </div>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      className="h-full relative overflow-hidden checkerboard"
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
    >
      {/* Canvas */}
      <div
        className="absolute"
        style={{
          transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
          transformOrigin: 'center center',
          left: '50%',
          top: '50%',
          marginLeft: -(displaySize.width / 2),
          marginTop: -(displaySize.height / 2),
          // 固定容器尺寸为显示尺寸（composite image 的实际尺寸）
          width: displaySize.width,
          height: displaySize.height,
        }}
      >
        {compositeImage ? (
          <img
            src={compositeImage}
            alt="PSD Preview"
            className="block shadow-2xl"
            // 不设置强制尺寸，使用图片的自然尺寸（与 displaySize 一致）
            draggable={false}
          />
        ) : (
          <div
            className="bg-canvas-800 border border-canvas-600"
            style={{ width: displaySize.width, height: displaySize.height }}
          >
            <div className="h-full flex items-center justify-center text-canvas-500">
              无预览
            </div>
          </div>
        )}

        {/* Selected Layer Highlights */}
        {selectedLayers
          .filter((layer) => isLayerEffectivelyVisible(layer)) // 只显示有效可见图层的边框
          .map((layer) => {
            // 计算裁剪到文档边界内的坐标和尺寸（基于文档坐标系）
            const clampedLeft = Math.max(0, Math.min(layer.left, document.width))
            const clampedTop = Math.max(0, Math.min(layer.top, document.height))
            const clampedRight = Math.max(0, Math.min(layer.right, document.width))
            const clampedBottom = Math.max(0, Math.min(layer.bottom, document.height))
            
            // 应用坐标缩放比例，将文档坐标转换为显示坐标
            const left = clampedLeft * coordScale.x
            const top = clampedTop * coordScale.y
            const width = Math.max(1, (clampedRight - clampedLeft) * coordScale.x)
            const height = Math.max(1, (clampedBottom - clampedTop) * coordScale.y)
            
            return (
              <div
                key={layer.id}
                className="absolute pointer-events-none"
                style={{
                  left: `${left}px`,
                  top: `${top}px`,
                  width: `${width}px`,
                  height: `${height}px`,
                  border: '2px solid #f97316',
                  boxShadow: '0 0 0 1px rgba(249, 115, 22, 0.3), 0 0 12px rgba(249, 115, 22, 0.3)',
                  backgroundColor: 'rgba(249, 115, 22, 0.08)',
                  boxSizing: 'border-box',
                }}
              >
                {/* Layer name label */}
                <div
                  className="absolute -top-6 left-0 px-1.5 py-0.5 text-xs font-medium text-white rounded shadow-sm whitespace-nowrap"
                  style={{
                    transform: 'translateY(-100%)',
                    background: 'linear-gradient(135deg, #f97316, #ea580c)',
                  }}
                >
                  {layer.name}
                </div>
              </div>
            )
          })}
        {/* Hidden layer indicators (show with dashed border) */}
        {selectedLayers
          .filter((layer) => !layer.visible)
          .map((layer) => {
            // 计算裁剪到文档边界内的坐标和尺寸（基于文档坐标系）
            const clampedLeft = Math.max(0, Math.min(layer.left, document.width))
            const clampedTop = Math.max(0, Math.min(layer.top, document.height))
            const clampedRight = Math.max(0, Math.min(layer.right, document.width))
            const clampedBottom = Math.max(0, Math.min(layer.bottom, document.height))
            
            // 应用坐标缩放比例，将文档坐标转换为显示坐标
            const left = clampedLeft * coordScale.x
            const top = clampedTop * coordScale.y
            const width = Math.max(1, (clampedRight - clampedLeft) * coordScale.x)
            const height = Math.max(1, (clampedBottom - clampedTop) * coordScale.y)
            
            return (
              <div
                key={layer.id}
                className="absolute pointer-events-none"
                style={{
                  left: `${left}px`,
                  top: `${top}px`,
                  width: `${width}px`,
                  height: `${height}px`,
                  border: '2px dashed rgba(249, 115, 22, 0.5)',
                  boxShadow: '0 0 0 1px rgba(249, 115, 22, 0.2)',
                  backgroundColor: 'rgba(249, 115, 22, 0.03)',
                }}
              >
                {/* Layer name label */}
                <div
                  className="absolute -top-6 left-0 px-1.5 py-0.5 text-xs font-medium text-white rounded shadow-sm whitespace-nowrap opacity-70"
                  style={{
                    transform: 'translateY(-100%)',
                    background: 'linear-gradient(135deg, rgba(249, 115, 22, 0.7), rgba(234, 88, 12, 0.7))',
                  }}
                >
                  {layer.name} (隐藏)
                </div>
              </div>
            )
          })}
      </div>

      {/* Zoom Controls */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-canvas-900/90 backdrop-blur-sm rounded-lg p-1 border border-canvas-700/50 shadow-lg">
        <button
          onClick={handleZoomOut}
          className="p-2 hover:bg-canvas-700/50 rounded text-canvas-400 hover:text-canvas-100 transition-colors"
          title="缩小"
        >
          <ZoomOut className="w-4 h-4" />
        </button>

        <div className="px-3 text-sm text-canvas-300 font-mono min-w-[60px] text-center">
          {Math.round(scale * 100)}%
        </div>

        <button
          onClick={handleZoomIn}
          className="p-2 hover:bg-canvas-700/50 rounded text-canvas-400 hover:text-canvas-100 transition-colors"
          title="放大"
        >
          <ZoomIn className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-canvas-700 mx-1" />

        <button
          onClick={handleFit}
          className="p-2 hover:bg-canvas-700/50 rounded text-canvas-400 hover:text-canvas-100 transition-colors"
          title="适应窗口"
        >
          <Maximize2 className="w-4 h-4" />
        </button>

        <button
          onClick={handleReset}
          className="p-2 hover:bg-canvas-700/50 rounded text-canvas-400 hover:text-canvas-100 transition-colors"
          title="重置"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Dimension Indicator */}
      <div className="absolute top-4 right-4 bg-canvas-900/90 backdrop-blur-sm rounded-lg px-3 py-1.5 border border-canvas-700/50 text-xs text-canvas-400 font-mono">
        {document.width} × {document.height}
      </div>
    </div>
  )
}
