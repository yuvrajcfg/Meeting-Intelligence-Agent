import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, ExternalLink, RefreshCw, Trash2, X } from 'lucide-react'
import { api } from '../api'
import { useWorkspaceStore } from '../store'

export type MenuItem = {
  label: string
  icon?: ReactNode
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
}

export function DropdownMenu({
  label,
  trigger,
  items,
  align = 'right',
}: {
  label: string
  trigger: ReactNode
  items: MenuItem[]
  align?: 'left' | 'right'
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    function handleOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  return (
    <div className="dropdown-root" ref={containerRef}>
      <button
        className="icon-button"
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {trigger}
      </button>
      {open && (
        <div className={`dropdown-menu ${align === 'left' ? 'align-left' : 'align-right'}`} role="menu">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              className={item.danger ? 'dropdown-item danger' : 'dropdown-item'}
              onClick={() => {
                setOpen(false)
                item.onSelect()
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function SettingsModal() {
  const settingsOpen = useWorkspaceStore((state) => state.settingsOpen)
  if (!settingsOpen) return null
  return <SettingsModalContent />
}

function SettingsModalContent() {
  const setSettingsOpen = useWorkspaceStore((state) => state.setSettingsOpen)
  const initials = useWorkspaceStore((state) => state.initials)
  const setInitials = useWorkspaceStore((state) => state.setInitials)
  const autoSendPrompts = useWorkspaceStore((state) => state.autoSendPrompts)
  const setAutoSendPrompts = useWorkspaceStore((state) => state.setAutoSendPrompts)
  const resetWorkspaceData = useWorkspaceStore((state) => state.resetWorkspaceData)
  const showToast = useWorkspaceStore((state) => state.showToast)

  const [draftInitials, setDraftInitials] = useState(initials)
  const [confirmReset, setConfirmReset] = useState(false)

  const health = useQuery({
    queryKey: ['api-health'],
    queryFn: () => api<{ status: string }>('/health'),
    retry: false,
  })

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setSettingsOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [setSettingsOpen])

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <button
        type="button"
        className="modal-scrim"
        aria-label="Close settings"
        onClick={() => setSettingsOpen(false)}
      />
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <span>Workspace</span>
            <h2 id="settings-title">Settings</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Close settings"
            onClick={() => setSettingsOpen(false)}
          >
            <X size={17} />
          </button>
        </div>

        <div className="modal-body">
          <section className="settings-group">
            <div className="settings-row-head">
              <div>
                <strong>API connection</strong>
                <span>FastAPI backend health status</span>
              </div>
              <button
                type="button"
                className="secondary-action"
                onClick={() => health.refetch()}
                disabled={health.isFetching}
              >
                <RefreshCw size={14} className={health.isFetching ? 'spinning' : ''} /> Check
              </button>
            </div>
            <div className="health-strip">
              <span className={`status-pill ${health.isError ? 'failed' : 'ready'}`}>
                {health.isFetching ? 'checking' : health.isError ? 'offline' : health.data?.status || 'ok'}
              </span>
              <a href="/docs" target="_blank" rel="noreferrer" className="text-link">
                API Docs <ExternalLink size={13} />
              </a>
              <a href="/api/v1/health" target="_blank" rel="noreferrer" className="text-link">
                Health JSON <ExternalLink size={13} />
              </a>
            </div>
          </section>

          <section className="settings-group">
            <label className="settings-field" htmlFor="profile-initials">
              <strong>Profile initials</strong>
              <span>Shown in the workspace avatar badge (1–3 characters)</span>
              <div className="inline-form">
                <input
                  id="profile-initials"
                  value={draftInitials}
                  maxLength={3}
                  onChange={(event) => setDraftInitials(event.target.value.toUpperCase())}
                  placeholder="SR"
                />
                <button
                  type="button"
                  className="primary-action"
                  onClick={() => {
                    setInitials(draftInitials)
                    showToast('Profile initials saved.', 'success')
                  }}
                >
                  <CheckCircle2 size={14} /> Save
                </button>
              </div>
            </label>
          </section>

          <section className="settings-group">
            <label className="settings-toggle">
              <div>
                <strong>Auto-send suggested prompts</strong>
                <span>Immediately submit when clicking a starter prompt in Ask</span>
              </div>
              <input
                type="checkbox"
                checked={autoSendPrompts}
                onChange={(event) => {
                  setAutoSendPrompts(event.target.checked)
                  showToast(
                    event.target.checked
                      ? 'Starter prompts will auto-send.'
                      : 'Starter prompts will fill the composer.',
                  )
                }}
              />
            </label>
          </section>

          <section className="settings-group">
            <div className="settings-row-head">
              <div>
                <strong>Local workspace data</strong>
                <span>Clear saved chat history and local collections (meetings stay intact)</span>
              </div>
              {confirmReset ? (
                <div className="inline-actions">
                  <button
                    type="button"
                    className="danger-action"
                    onClick={() => {
                      resetWorkspaceData()
                      setConfirmReset(false)
                      showToast('Cleared local chat history and collections.', 'success')
                    }}
                  >
                    Confirm clear
                  </button>
                  <button
                    type="button"
                    className="ghost-action"
                    onClick={() => setConfirmReset(false)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="danger-action"
                  onClick={() => setConfirmReset(true)}
                >
                  <Trash2 size={14} /> Clear local data
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

export function ToastBanner() {
  const toast = useWorkspaceStore((state) => state.toast)
  const clearToast = useWorkspaceStore((state) => state.clearToast)

  if (!toast) return null

  return (
    <div className={`toast-banner ${toast.tone || 'info'}`} role="status" aria-live="polite">
      <span>{toast.text}</span>
      <button type="button" aria-label="Dismiss notification" onClick={clearToast}>
        <X size={14} />
      </button>
    </div>
  )
}
