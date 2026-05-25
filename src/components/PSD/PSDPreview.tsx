import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { ZoomIn, ZoomOut, Maximize2, Move, RotateCcw, EyeOff } from 'lucide-react'
import { usePsdStore, useSelectedLayers } from '../../store/psdStore'
import { isLayerEffectivelyVisible, renderDocumentComposite } from '../../core/psd/parser'
import type { LayerInfo } from '../../core/psd/types'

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

  // 预览图实时从「修改后的图层树」重新合成 —— 重命名 / 合并 / 删除 / 显隐
  // 都会立即反映到画面。隐藏图层仍叠虚线框 + 角标，标出其原本位置。
  const displaySize = useMemo(() => {
    if (!document) return { width: 0, height: 0 }
    return { width: document.width, height: document.height }
  }, [document])

  // 每当图层树变化（document 引用改变）就重新合成预览图；
  // 单纯切换选中状态不会改变 document 引用，因此不会触发重渲。
  const compositeImage = useMemo(() => {
    if (!document) return null
    return (
      renderDocumentComposite(document.layers, document.width, document.height) ??
      document.compositeImage ??
      null
    )
  }, [document])

  // 收集"用户直接隐藏的子树根"用来画标记。
  // 父图层若已隐藏，跳过其后代（避免每个叶子都画一个 bbox 形成视觉噪音）。
  const hiddenMarkers = useMemo(() => {
    if (!document) return [] as LayerInfo[]
    const out: LayerInfo[] = []
    function visit(layers: LayerInfo[]): void {
      for (const layer of layers) {
        if (!layer.visible) {
          out.push(layer)
          continue // 该图层已隐藏，子节点不再单独标记
        }
        if (layer.children) visit(layer.children)
      }
    }
    visit(document.layers)
    return out
  }, [document])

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
            // 强制按文档尺寸显示：若原始合成图自带裁切/缩放（compositeImageSize ≠ doc 尺寸），
            // CSS 会把它拉伸到 doc 尺寸，与 regen 的画布坐标系保持一致。
            width={displaySize.width}
            height={displaySize.height}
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
            // 高亮框裁剪到文档边界内（基于文档坐标系，displaySize 即文档尺寸）
            const clampedLeft = Math.max(0, Math.min(layer.left, document.width))
            const clampedTop = Math.max(0, Math.min(layer.top, document.height))
            const clampedRight = Math.max(0, Math.min(layer.right, document.width))
            const clampedBottom = Math.max(0, Math.min(layer.bottom, document.height))

            const left = clampedLeft
            const top = clampedTop
            const width = Math.max(1, clampedRight - clampedLeft)
            const height = Math.max(1, clampedBottom - clampedTop)
            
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
        {/* Hidden layer indicators —— 所有用户隐藏的图层（不依赖选中状态） */}
        {hiddenMarkers.map((layer) => {
          const clampedLeft = Math.max(0, Math.min(layer.left, document.width))
          const clampedTop = Math.max(0, Math.min(layer.top, document.height))
          const clampedRight = Math.max(0, Math.min(layer.right, document.width))
          const clampedBottom = Math.max(0, Math.min(layer.bottom, document.height))

          const left = clampedLeft
          const top = clampedTop
          const width = Math.max(1, clampedRight - clampedLeft)
          const height = Math.max(1, clampedBottom - clampedTop)

          return (
            <div
              key={`hidden-${layer.id}`}
              className="absolute pointer-events-none"
              style={{
                left: `${left}px`,
                top: `${top}px`,
                width: `${width}px`,
                height: `${height}px`,
                border: '2px dashed rgba(148, 163, 184, 0.65)',
                boxShadow: '0 0 0 1px rgba(15, 23, 42, 0.35)',
                backgroundColor: 'rgba(15, 23, 42, 0.25)',
                boxSizing: 'border-box',
              }}
            >
              <div
                className="absolute top-1 left-1 flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium text-canvas-100 rounded shadow whitespace-nowrap"
                style={{ background: 'rgba(15, 23, 42, 0.85)' }}
              >
                <EyeOff className="w-3 h-3" />
                {layer.name}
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
