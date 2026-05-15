import { Settings, Download, Layers, Sparkles, Loader2 } from 'lucide-react'
import { useSettingsStore, ENGINE_DISPLAY_NAMES, AI_PROVIDER_NAMES } from '../../store/settingsStore'
import type { GameEngine, AIProvider } from '../../store/settingsStore'
import { useAIStore } from '../../store/aiStore'

interface HeaderProps {
  onOpenSettings: () => void
  onExport: () => void
  hasDocument: boolean
}

export function Header({ onOpenSettings, onExport, hasDocument }: HeaderProps) {
  const { selectedEngine, setSelectedEngine, aiConfig, setAIProvider } = useSettingsStore()
  const isAnalyzing = useAIStore((state) => state.isAnalyzing)

  return (
    <header className="h-14 bg-canvas-900/80 backdrop-blur-lg border-b border-canvas-700/50 flex items-center justify-between px-4 z-50">
      {/* Logo */}
      <div className="flex items-center gap-3">
        <div className="relative">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-accent-500 to-cyber-500 flex items-center justify-center text-white font-bold text-sm shadow-lg shadow-accent-500/20">
            Ps
          </div>
          <div className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-cyber-400 flex items-center justify-center">
            <Sparkles className="w-2.5 h-2.5 text-canvas-900" />
          </div>
        </div>
        <div>
          <h1 className="text-lg font-semibold text-canvas-100 font-display tracking-tight">
            AutoPSD
          </h1>
          <p className="text-[10px] text-canvas-500 -mt-0.5">AI-Powered Converter</p>
        </div>
      </div>

      {/* Center Controls */}
      <div className="flex items-center gap-3">
        {/* Engine Selector */}
        <div className={`flex items-center gap-2 bg-canvas-800/50 rounded-lg px-3 py-1.5 border border-canvas-700/50 ${isAnalyzing ? 'opacity-50' : ''}`}>
          <Layers className="w-4 h-4 text-accent-400" />
          <select
            value={selectedEngine}
            onChange={(e) => setSelectedEngine(e.target.value as GameEngine)}
            disabled={isAnalyzing}
            className="bg-transparent text-sm text-canvas-200 border-none focus:ring-0 cursor-pointer pr-6 disabled:cursor-not-allowed"
          >
            {Object.entries(ENGINE_DISPLAY_NAMES).map(([key, name]) => (
              <option key={key} value={key} className="bg-canvas-800">
                {name}
              </option>
            ))}
          </select>
        </div>

        {/* AI Provider Selector */}
        <div className={`flex items-center gap-2 bg-canvas-800/50 rounded-lg px-3 py-1.5 border border-canvas-700/50 ${isAnalyzing ? 'opacity-50' : ''}`}>
          {isAnalyzing ? (
            <Loader2 className="w-4 h-4 text-cyber-400 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4 text-cyber-400" />
          )}
          <select
            value={aiConfig.provider}
            onChange={(e) => setAIProvider(e.target.value as AIProvider)}
            disabled={isAnalyzing}
            className="bg-transparent text-sm text-canvas-200 border-none focus:ring-0 cursor-pointer pr-6 disabled:cursor-not-allowed"
          >
            {Object.entries(AI_PROVIDER_NAMES).map(([key, name]) => (
              <option key={key} value={key} className="bg-canvas-800">
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Right Actions */}
      <div className="flex items-center gap-2">
        <button
          onClick={onOpenSettings}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-canvas-800/50 hover:bg-canvas-700/50 border border-canvas-700/50 text-canvas-300 hover:text-canvas-100 transition-all text-sm"
        >
          <Settings className="w-4 h-4" />
          <span>设置</span>
        </button>

        <button
          onClick={onExport}
          disabled={!hasDocument}
          className="flex items-center gap-2 px-4 py-1.5 rounded-lg bg-gradient-to-r from-accent-500 to-accent-600 hover:from-accent-400 hover:to-accent-500 text-white font-medium transition-all text-sm disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-accent-500/20 btn-glow"
        >
          <Download className="w-4 h-4" />
          <span>导出</span>
        </button>
      </div>
    </header>
  )
}
