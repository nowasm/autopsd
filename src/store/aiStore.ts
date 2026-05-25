import { create } from 'zustand'
import type { AISuggestion } from '../core/psd/types'

// 调试日志条目类型
export interface DebugLogEntry {
  id: string
  timestamp: number
  type: 'request' | 'response' | 'error' | 'info'
  title: string
  content: string
  metadata?: Record<string, unknown>
}

interface AIState {
  isAnalyzing: boolean
  suggestions: AISuggestion[]
  analysisError: string | null
  lastAnalysisTime: number | null
  rawResponse: string | null

  // 「UI 功能实装提示词」生成状态
  functionalSpec: string | null
  isGeneratingSpec: boolean
  specError: string | null

  // 调试面板状态
  debugPanelOpen: boolean
  debugLogs: DebugLogEntry[]

  // Actions
  setAnalyzing: (analyzing: boolean) => void
  setSuggestions: (suggestions: AISuggestion[]) => void
  setAnalysisError: (error: string | null) => void
  applySuggestion: (id: string) => void
  ignoreSuggestion: (id: string) => void
  clearSuggestions: () => void
  setRawResponse: (response: string | null) => void

  // 功能实装提示词 Actions
  setFunctionalSpec: (spec: string | null) => void
  setGeneratingSpec: (b: boolean) => void
  setSpecError: (e: string | null) => void
  clearFunctionalSpec: () => void

  // 调试面板 Actions
  setDebugPanelOpen: (open: boolean) => void
  addDebugLog: (log: Omit<DebugLogEntry, 'id' | 'timestamp'>) => void
  clearDebugLogs: () => void
}

export const useAIStore = create<AIState>((set) => ({
  isAnalyzing: false,
  suggestions: [],
  analysisError: null,
  lastAnalysisTime: null,
  rawResponse: null,
  functionalSpec: null,
  isGeneratingSpec: false,
  specError: null,
  debugPanelOpen: false,
  debugLogs: [],

  setAnalyzing: (isAnalyzing) => set({ isAnalyzing, analysisError: null }),

  setSuggestions: (suggestions) =>
    set({
      suggestions,
      isAnalyzing: false,
      lastAnalysisTime: Date.now(),
      analysisError: null,
    }),

  setAnalysisError: (analysisError) =>
    set({ analysisError, isAnalyzing: false }),

  applySuggestion: (id) =>
    set((state) => ({
      suggestions: state.suggestions.map((s) =>
        s.id === id ? { ...s, applied: true, ignored: false } : s
      ),
    })),

  ignoreSuggestion: (id) =>
    set((state) => ({
      suggestions: state.suggestions.map((s) =>
        s.id === id ? { ...s, ignored: true, applied: false } : s
      ),
    })),

  clearSuggestions: () =>
    set({
      suggestions: [],
      analysisError: null,
      rawResponse: null,
    }),

  setRawResponse: (rawResponse) => set({ rawResponse }),

  setFunctionalSpec: (functionalSpec) =>
    set({ functionalSpec, isGeneratingSpec: false, specError: null }),

  setGeneratingSpec: (isGeneratingSpec) =>
    set((state) => ({
      isGeneratingSpec,
      specError: isGeneratingSpec ? null : state.specError,
    })),

  setSpecError: (specError) => set({ specError, isGeneratingSpec: false }),

  clearFunctionalSpec: () =>
    set({ functionalSpec: null, specError: null, isGeneratingSpec: false }),

  setDebugPanelOpen: (debugPanelOpen) => set({ debugPanelOpen }),
  
  addDebugLog: (log) =>
    set((state) => ({
      debugLogs: [
        ...state.debugLogs,
        {
          ...log,
          id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          timestamp: Date.now(),
        },
      ],
    })),
    
  clearDebugLogs: () => set({ debugLogs: [] }),
}))
