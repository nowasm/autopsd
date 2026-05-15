import { useCallback, useState, useRef, useEffect } from 'react'
import { Upload, FolderOpen } from 'lucide-react'
import { Header } from './components/Layout/Header'
import { StatusBar } from './components/Layout/StatusBar'
import { LayerTree } from './components/PSD/LayerTree'
import { PSDPreview } from './components/PSD/PSDPreview'
import { AIPanel } from './components/AI/AIPanel'
import { Inspector } from './components/Inspector/Inspector'
import { SettingsModal } from './components/Settings/SettingsModal'
import { ExportModal } from './components/Export/ExportModal'
import { usePsdStore } from './store/psdStore'
import { parsePsdFile } from './core/psd/parser'

function App() {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [isDragOver, setIsDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dragCounterRef = useRef(0)

  const document = usePsdStore((state) => state.document)
  const setDocument = usePsdStore((state) => state.setDocument)
  const setLoading = usePsdStore((state) => state.setLoading)
  const setError = usePsdStore((state) => state.setError)

  const handleFile = useCallback(
    async (file: File) => {
      if (!file.name.toLowerCase().endsWith('.psd')) {
        setError('请选择 PSD 文件')
        return
      }

      setLoading(true)
      setError(null)

      try {
        const doc = await parsePsdFile(file)
        setDocument(doc)
      } catch (error) {
        console.error('Failed to parse PSD:', error)
        setError(
          '解析 PSD 失败: ' +
            (error instanceof Error ? error.message : '未知错误')
        )
      }
    },
    [setDocument, setLoading, setError]
  )

  // Use global drag/drop handlers to prevent browser default behavior
  useEffect(() => {
    const handleGlobalDragOver = (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
    }

    const handleGlobalDrop = (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
    }

    // Prevent default drag behaviors on the entire window
    window.addEventListener('dragover', handleGlobalDragOver)
    window.addEventListener('drop', handleGlobalDrop)

    return () => {
      window.removeEventListener('dragover', handleGlobalDragOver)
      window.removeEventListener('drop', handleGlobalDrop)
    }
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      dragCounterRef.current = 0
      setIsDragOver(false)

      const file = e.dataTransfer.files[0]
      if (file) {
        handleFile(file)
      }
    },
    [handleFile]
  )

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounterRef.current++
    
    // Check if dragging files
    if (e.dataTransfer.types.includes('Files')) {
      setIsDragOver(true)
    }
  }, [])

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    // Set dropEffect to indicate this is a valid drop target
    e.dataTransfer.dropEffect = 'copy'
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounterRef.current--
    
    // Only hide overlay when truly leaving the container
    if (dragCounterRef.current === 0) {
      setIsDragOver(false)
    }
  }, [])

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      if (file) {
        handleFile(file)
      }
    },
    [handleFile]
  )

  const handleOpenFile = () => {
    fileInputRef.current?.click()
  }

  return (
    <div className="h-screen flex flex-col bg-canvas-950">
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".psd"
        onChange={handleFileSelect}
        className="hidden"
      />

      {/* Header */}
      <Header
        onOpenSettings={() => setSettingsOpen(true)}
        onExport={() => setExportOpen(true)}
        hasDocument={!!document}
      />

      {/* Main Content */}
      <div 
        className="flex-1 flex min-h-0 relative"
        onDrop={handleDrop}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
      >
        {/* Drag Overlay */}
        {isDragOver && (
          <div className="absolute inset-0 z-40 bg-canvas-950/90 backdrop-blur-sm flex items-center justify-center border-2 border-dashed border-cyber-400 m-2 rounded-xl pointer-events-none">
            <div className="text-center">
              <Upload className="w-16 h-16 text-cyber-400 mx-auto mb-4 animate-bounce" />
              <p className="text-xl text-canvas-200">释放以打开 PSD 文件</p>
            </div>
          </div>
        )}

        {/* Left Panel - Layer Tree */}
        <aside className="w-72 flex-shrink-0 bg-canvas-900/50 border-r border-canvas-700/50 flex flex-col">
          <div className="flex items-center justify-between p-3 border-b border-canvas-700/50">
            <h2 className="text-sm font-semibold text-canvas-300 uppercase tracking-wider">
              图层
            </h2>
            <button
              onClick={handleOpenFile}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-canvas-700/50 hover:bg-canvas-600/50 text-canvas-300 rounded-lg transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              打开
            </button>
          </div>
          <div className="flex-1 overflow-hidden">
            <LayerTree />
          </div>
        </aside>

        {/* Center - PSD Preview */}
        <main className="flex-1 min-w-0">
          <PSDPreview />
        </main>

        {/* Right Panel - Inspector + AI Panel */}
        <aside className="w-80 flex-shrink-0 bg-canvas-900/50 border-l border-canvas-700/50 flex flex-col">
          {/* Inspector - Upper Section */}
          <div className="flex-shrink-0 max-h-[45%] overflow-hidden border-b border-canvas-700/50">
            <Inspector />
          </div>
          {/* AI Panel - Lower Section */}
          <div className="flex-1 min-h-0 overflow-hidden">
            <AIPanel />
          </div>
        </aside>
      </div>

      {/* Status Bar */}
      <StatusBar />

      {/* Modals */}
      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ExportModal isOpen={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  )
}

export default App
