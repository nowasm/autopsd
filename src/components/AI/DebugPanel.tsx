import { useState, useRef, useEffect } from 'react'
import { X, Trash2, Copy, Check, ChevronDown, ChevronRight, Bug, Send, ArrowDownLeft, AlertTriangle, Info } from 'lucide-react'
import { useAIStore, type DebugLogEntry } from '../../store/aiStore'

interface DebugPanelProps {
  isOpen: boolean
  onClose: () => void
}

function LogEntryItem({ entry }: { entry: DebugLogEntry }) {
  const [expanded, setExpanded] = useState(true)
  const [copied, setCopied] = useState(false)

  const getIcon = () => {
    switch (entry.type) {
      case 'request':
        return <Send className="w-4 h-4 text-cyber-400" />
      case 'response':
        return <ArrowDownLeft className="w-4 h-4 text-accent-400" />
      case 'error':
        return <AlertTriangle className="w-4 h-4 text-red-400" />
      case 'info':
        return <Info className="w-4 h-4 text-canvas-400" />
    }
  }

  const getBgColor = () => {
    switch (entry.type) {
      case 'request':
        return 'bg-cyber-500/5 border-cyber-500/20'
      case 'response':
        return 'bg-accent-500/5 border-accent-500/20'
      case 'error':
        return 'bg-red-500/10 border-red-500/20'
      case 'info':
        return 'bg-canvas-700/30 border-canvas-600/30'
    }
  }

  const getTypeLabel = () => {
    switch (entry.type) {
      case 'request':
        return '请求'
      case 'response':
        return '响应'
      case 'error':
        return '错误'
      case 'info':
        return '信息'
    }
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(entry.content)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error('Failed to copy:', err)
    }
  }

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp)
    return date.toLocaleTimeString('zh-CN', { 
      hour: '2-digit', 
      minute: '2-digit', 
      second: '2-digit',
      hour12: false 
    })
  }

  return (
    <div className={`rounded-lg border ${getBgColor()} overflow-hidden`}>
      {/* Header */}
      <div 
        className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-canvas-700/20 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <button className="p-0.5 hover:bg-canvas-600/30 rounded">
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-canvas-400" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-canvas-400" />
          )}
        </button>
        {getIcon()}
        <span className="text-xs font-medium text-canvas-300 uppercase tracking-wider">
          {getTypeLabel()}
        </span>
        <span className="text-sm font-medium text-canvas-200 flex-1 truncate">
          {entry.title}
        </span>
        <span className="text-xs text-canvas-500">
          {formatTime(entry.timestamp)}
        </span>
        <button
          onClick={(e) => {
            e.stopPropagation()
            handleCopy()
          }}
          className="p-1 hover:bg-canvas-600/50 rounded transition-colors"
          title="复制内容"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-accent-400" />
          ) : (
            <Copy className="w-3.5 h-3.5 text-canvas-400" />
          )}
        </button>
      </div>

      {/* Content */}
      {expanded && (
        <div className="border-t border-canvas-700/30">
          {/* Metadata */}
          {entry.metadata && Object.keys(entry.metadata).length > 0 && (
            <div className="px-3 py-2 bg-canvas-800/30 border-b border-canvas-700/30">
              <div className="flex flex-wrap gap-3">
                {Object.entries(entry.metadata).map(([key, value]) => (
                  <div key={key} className="text-xs">
                    <span className="text-canvas-500">{key}: </span>
                    <span className="text-canvas-300">{String(value)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          
          {/* Content */}
          <div className="p-3 max-h-96 overflow-auto">
            <pre className="text-xs text-canvas-300 font-mono whitespace-pre-wrap break-all leading-relaxed">
              {entry.content}
            </pre>
          </div>
        </div>
      )}
    </div>
  )
}

export function DebugPanel({ isOpen, onClose }: DebugPanelProps) {
  const { debugLogs, clearDebugLogs } = useAIStore()
  const logsEndRef = useRef<HTMLDivElement>(null)
  const [autoScroll, setAutoScroll] = useState(true)

  // 自动滚动到底部
  useEffect(() => {
    if (autoScroll && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [debugLogs, autoScroll])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />
      
      {/* Panel */}
      <div className="relative w-full max-w-4xl max-h-[85vh] bg-canvas-900 border border-canvas-700/50 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex-shrink-0 flex items-center justify-between px-5 py-4 border-b border-canvas-700/50 bg-canvas-800/50">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-cyber-500/10 rounded-lg">
              <Bug className="w-5 h-5 text-cyber-400" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-canvas-100">AI 调试面板</h2>
              <p className="text-xs text-canvas-400">查看 AI 交互的详细过程</p>
            </div>
          </div>
          
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-xs text-canvas-400 cursor-pointer">
              <input
                type="checkbox"
                checked={autoScroll}
                onChange={(e) => setAutoScroll(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-canvas-600 bg-canvas-800 text-cyber-500 focus:ring-cyber-500/30"
              />
              自动滚动
            </label>
            
            <button
              onClick={clearDebugLogs}
              disabled={debugLogs.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-canvas-700/50 hover:bg-canvas-600/50 text-canvas-300 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              title="清除日志"
            >
              <Trash2 className="w-3.5 h-3.5" />
              清除
            </button>
            
            <button
              onClick={onClose}
              className="p-2 hover:bg-canvas-700/50 rounded-lg transition-colors"
            >
              <X className="w-5 h-5 text-canvas-400" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {debugLogs.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 text-center">
              <Bug className="w-12 h-12 text-canvas-600 mb-3" />
              <p className="text-canvas-400">暂无调试日志</p>
              <p className="text-sm text-canvas-500 mt-1">
                发送 AI 分析请求后，这里会显示详细的交互过程
              </p>
            </div>
          ) : (
            <>
              {debugLogs.map((entry) => (
                <LogEntryItem key={entry.id} entry={entry} />
              ))}
              <div ref={logsEndRef} />
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex-shrink-0 px-5 py-3 border-t border-canvas-700/50 bg-canvas-800/30">
          <div className="flex items-center justify-between text-xs text-canvas-500">
            <span>共 {debugLogs.length} 条日志</span>
            <span>
              {debugLogs.filter(l => l.type === 'request').length} 请求 · 
              {debugLogs.filter(l => l.type === 'response').length} 响应 · 
              {debugLogs.filter(l => l.type === 'error').length} 错误
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
