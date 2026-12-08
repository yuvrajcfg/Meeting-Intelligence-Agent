export type Meeting = {
  id: number
  title: string
  created_at: string
  updated_at?: string
  transcript?: string
  indexing_status: string
  indexing_error?: string | null
  file_name?: string | null
  file_type?: string | null
  file_size?: number | null
  uploaded_at?: string | null
  indexed_at?: string | null
  chunk_count?: number | null
}

export type Source = {
  source_id: string
  meeting_id: number
  meeting_title: string
  chunk_index?: number
  excerpt?: string
}

export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, { cache: 'no-store', ...options })
  const text = await response.text()
  let body: Record<string, unknown> = {}
  if (text) {
    try {
      body = JSON.parse(text) as Record<string, unknown>
    } catch {
      body = { detail: text }
    }
  }
  if (!response.ok) {
    const detail = typeof body.detail === 'string' ? body.detail : `Request failed (${response.status})`
    throw new Error(detail)
  }
  return body as T
}

export function formatBytes(bytes?: number | null) {
  if (!bytes) return 'No size'
  return bytes < 1_000_000
    ? `${Math.max(1, Math.round(bytes / 1000))} KB`
    : `${(bytes / 1_000_000).toFixed(1)} MB`
}

export function statusTone(status: string) {
  if (status === 'ready') return 'ready'
  if (status === 'failed') return 'failed'
  if (status === 'pending' || status === 'processing') return 'processing'
  return 'queued'
}
