import { create } from 'zustand'
import { api, type ChatMessage, type Source } from './api'

export type Collection = {
  id: string
  name: string
  description: string
  meetingIds: number[]
  createdAt: string
}

export type ToastMessage = {
  id: number
  text: string
  tone?: 'info' | 'success' | 'error'
}

const COLLECTIONS_KEY = 'meeting-intelligence.collections.v1'
const SETTINGS_KEY = 'meeting-intelligence.settings.v1'

type PersistedSettings = {
  initials: string
  autoSendPrompts: boolean
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

const initialSettings = readJson<PersistedSettings>(SETTINGS_KEY, {
  initials: 'SR',
  autoSendPrompts: true,
})

const initialCollections = readJson<Collection[]>(COLLECTIONS_KEY, [])

type WorkspaceState = {
  // Chat state (persisted across tab switches)
  question: string
  history: ChatMessage[]
  sources: Source[]
  selectedSource: Source | null
  thinking: boolean
  setQuestion: (value: string) => void
  appendMessage: (message: ChatMessage, maxLength?: number) => void
  setSources: (sources: Source[]) => void
  setSelectedSource: (source: Source | null) => void
  setThinking: (thinking: boolean) => void
  askQuestion: (rawPrompt: string) => Promise<void>
  clearChat: () => void

  // Settings & Overlays
  settingsOpen: boolean
  initials: string
  autoSendPrompts: boolean
  setSettingsOpen: (open: boolean) => void
  setInitials: (initials: string) => void
  setAutoSendPrompts: (enabled: boolean) => void
  resetWorkspaceData: () => void

  // Collections (persisted locally)
  collections: Collection[]
  createCollection: (name: string, description: string) => Collection
  deleteCollection: (id: string) => void
  toggleMeetingInCollection: (collectionId: string, meetingId: number) => void
  removeMeetingFromAllCollections: (meetingId: number) => void

  // Toast feedback
  toast: ToastMessage | null
  showToast: (text: string, tone?: ToastMessage['tone']) => void
  clearToast: () => void
}

let toastTimer: number | undefined

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  question: '',
  history: [],
  sources: [],
  selectedSource: null,
  thinking: false,

  setQuestion: (question) => set({ question }),
  appendMessage: (message, maxLength) =>
    set((state) => {
      const next = [...state.history, message]
      return { history: maxLength ? next.slice(-maxLength) : next }
    }),
  setSources: (sources) => set({ sources, selectedSource: sources[0] || null }),
  setSelectedSource: (selectedSource) => set({ selectedSource }),
  setThinking: (thinking) => set({ thinking }),
  askQuestion: async (rawPrompt) => {
    const prompt = rawPrompt.trim()
    if (!prompt || get().thinking) return
    const priorHistory = get()
      .history.slice(-8)
      .map(({ role, content }) => ({ role, content }))

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      role: 'user',
      content: prompt,
    }
    set((state) => ({
      history: [...state.history, userMessage],
      thinking: true,
      question: '',
    }))
    try {
      const response = await api<{ answer: string; sources: Source[] }>('/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: prompt, history: priorHistory }),
      })
      set((state) => ({
        sources: response.sources,
        selectedSource: response.sources[0] || null,
        history: [
          ...state.history,
          {
            id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            role: 'assistant' as const,
            content: response.answer,
          },
        ].slice(-8),
      }))
    } catch (error) {
      set((state) => ({
        sources: [],
        selectedSource: null,
        history: [
          ...state.history,
          {
            id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            role: 'assistant' as const,
            content: error instanceof Error ? error.message : 'The answer could not be generated.',
          },
        ].slice(-8),
      }))
    } finally {
      set({ thinking: false })
    }
  },
  clearChat: () => set({ history: [], sources: [], selectedSource: null, question: '' }),

  settingsOpen: false,
  initials: initialSettings.initials || 'SR',
  autoSendPrompts: initialSettings.autoSendPrompts ?? true,
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setInitials: (raw) => {
    const cleaned = raw.trim().toUpperCase().slice(0, 3) || 'SR'
    set({ initials: cleaned })
    writeJson(SETTINGS_KEY, { initials: cleaned, autoSendPrompts: get().autoSendPrompts })
  },
  setAutoSendPrompts: (autoSendPrompts) => {
    set({ autoSendPrompts })
    writeJson(SETTINGS_KEY, { initials: get().initials, autoSendPrompts })
  },
  resetWorkspaceData: () => {
    set({ history: [], sources: [], selectedSource: null, question: '', collections: [] })
    writeJson(COLLECTIONS_KEY, [])
  },

  collections: initialCollections,
  createCollection: (name, description) => {
    const collection: Collection = {
      id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: name.trim(),
      description: description.trim(),
      meetingIds: [],
      createdAt: new Date().toISOString(),
    }
    const next = [collection, ...get().collections]
    set({ collections: next })
    writeJson(COLLECTIONS_KEY, next)
    return collection
  },
  deleteCollection: (id) => {
    const next = get().collections.filter((col) => col.id !== id)
    set({ collections: next })
    writeJson(COLLECTIONS_KEY, next)
  },
  toggleMeetingInCollection: (collectionId, meetingId) => {
    const next = get().collections.map((col) => {
      if (col.id !== collectionId) return col
      const exists = col.meetingIds.includes(meetingId)
      return {
        ...col,
        meetingIds: exists
          ? col.meetingIds.filter((id) => id !== meetingId)
          : [...col.meetingIds, meetingId],
      }
    })
    set({ collections: next })
    writeJson(COLLECTIONS_KEY, next)
  },
  removeMeetingFromAllCollections: (meetingId) => {
    const next = get().collections.map((col) => ({
      ...col,
      meetingIds: col.meetingIds.filter((id) => id !== meetingId),
    }))
    set({ collections: next })
    writeJson(COLLECTIONS_KEY, next)
  },

  toast: null,
  showToast: (text, tone = 'info') => {
    if (toastTimer !== undefined) window.clearTimeout(toastTimer)
    const id = Date.now()
    set({ toast: { id, text, tone } })
    toastTimer = window.setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null })
    }, 3200)
  },
  clearToast: () => {
    if (toastTimer !== undefined) window.clearTimeout(toastTimer)
    set({ toast: null })
  },
}))
