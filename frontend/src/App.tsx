import { useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity, ArrowUpRight, BookOpenText, Check, ChevronLeft, ChevronRight, Copy,
  Download, ExternalLink, FileText, FolderKanban, Layers, LayoutDashboard, Menu,
  MessageSquareText, MoreHorizontal, Paperclip, Pencil, Plus, RefreshCw,
  Search, Settings, ShieldCheck, Sparkles, Trash2, Upload, X,
} from 'lucide-react'
import { Link, NavLink, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, formatBytes, statusTone, type ChatMessage, type Meeting } from './api'
import { AiAgentBackdrop } from './components/AiAgentBackdrop'
import { DropdownMenu, SettingsModal, ToastBanner } from './components/Overlays'
import { useWorkspaceStore } from './store'

function useMeetings(limit = 100) {
  return useQuery({
    queryKey: ['meetings', limit],
    queryFn: () => api<{ items: Meeting[] }>(`/meetings?limit=${limit}`),
    refetchInterval: (query) =>
      query.state.data?.items.some((meeting) =>
        meeting.indexing_status === 'pending' || meeting.indexing_status === 'processing'
      ) ? 1500 : false,
  })
}

function useMeetingsRefresh(label: string) {
  const query = useMeetings()
  const queryClient = useQueryClient()
  const showToast = useWorkspaceStore((state) => state.showToast)
  const [refreshing, setRefreshing] = useState(false)

  async function refresh() {
    if (refreshing) return
    setRefreshing(true)
    try {
      const [result] = await Promise.all([
        query.refetch({ throwOnError: true }),
        queryClient.invalidateQueries({ queryKey: ['meeting-search'] }),
        new Promise((resolve) => window.setTimeout(resolve, 420)),
      ])
      const count = result.data?.items.length ?? 0
      showToast(`${label} refreshed (${count} ${count === 1 ? 'meeting' : 'meetings'}).`, 'success')
    } catch (error) {
      showToast(error instanceof Error ? error.message : `Could not refresh ${label.toLowerCase()}.`, 'error')
    } finally {
      setRefreshing(false)
    }
  }

  return {
    ...query,
    refresh,
    refreshing: refreshing || query.isFetching,
    lastSynced: query.dataUpdatedAt
      ? new Date(query.dataUpdatedAt).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      : null,
  }
}

const navItems = [
  { label: 'Overview', icon: LayoutDashboard, to: '/' },
  { label: 'Ask', icon: MessageSquareText, to: '/chat' },
  { label: 'Meetings', icon: FileText, to: '/meetings' },
  { label: 'Collections', icon: FolderKanban, to: '/collections' },
  { label: 'Search', icon: Search, to: '/search' },
  { label: 'Activity', icon: Activity, to: '/activity' },
]

function greetingForHour() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

function WorkspaceRail({
  collapsed,
  onToggle,
  onNavigate,
}: {
  collapsed: boolean
  onToggle: () => void
  onNavigate?: () => void
}) {
  const setSettingsOpen = useWorkspaceStore((state) => state.setSettingsOpen)

  return (
    <aside className={collapsed ? 'rail rail-collapsed' : 'rail'}>
      <Link className="rail-brand" to="/" onClick={onNavigate}>
        <div className="brand-glyph"><BookOpenText size={18} /></div>
        {!collapsed && <div><strong>Meeting Intelligence</strong><span>Evidence workspace</span></div>}
      </Link>
      <nav className="rail-nav" aria-label="Primary navigation">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={onNavigate}
            className={({ isActive }) => `rail-link ${isActive ? 'active' : ''}`}
            title={collapsed ? item.label : undefined}
          >
            <item.icon size={18} strokeWidth={1.8} />
            {!collapsed && <span>{item.label}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="rail-footer">
        <button
          className="rail-link"
          type="button"
          title={collapsed ? 'Settings' : undefined}
          onClick={() => {
            onNavigate?.()
            setSettingsOpen(true)
          }}
        >
          <Settings size={18} strokeWidth={1.8} /> {!collapsed && <span>Settings</span>}
        </button>
        <button
          className="collapse-button"
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>
    </aside>
  )
}

function TopBar({ onMenu }: { onMenu: () => void }) {
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const initials = useWorkspaceStore((state) => state.initials)
  const setSettingsOpen = useWorkspaceStore((state) => state.setSettingsOpen)
  const showToast = useWorkspaceStore((state) => state.showToast)
  const title = navItems.find((item) => item.to === location.pathname)?.label || 'Overview'

  return (
    <header className="topbar">
      <button className="mobile-menu" type="button" onClick={onMenu} aria-label="Open navigation">
        <Menu size={20} />
      </button>
      <div><span className="topbar-kicker">Workspace</span><strong>{title}</strong></div>
      <div className="topbar-actions">
        <Link className="icon-button" to="/search" aria-label="Search"><Search size={17} /></Link>
        <DropdownMenu
          label="More options"
          trigger={<MoreHorizontal size={18} />}
          items={[
            {
              label: 'Ask a question',
              icon: <MessageSquareText size={15} />,
              onSelect: () => navigate('/chat'),
            },
            {
              label: 'Upload transcript',
              icon: <Upload size={15} />,
              onSelect: () => navigate('/meetings'),
            },
            {
              label: 'Refresh workspace data',
              icon: <RefreshCw size={15} />,
              onSelect: () => {
                queryClient.invalidateQueries()
                showToast('Refreshed workspace data.')
              },
            },
            {
              label: 'Open API docs',
              icon: <ExternalLink size={15} />,
              onSelect: () => window.open('/docs', '_blank', 'noopener,noreferrer'),
            },
            {
              label: 'Settings',
              icon: <Settings size={15} />,
              onSelect: () => setSettingsOpen(true),
            },
          ]}
        />
        <button
          type="button"
          className="avatar"
          aria-label="Open workspace settings"
          title="Settings"
          onClick={() => setSettingsOpen(true)}
        >
          {initials}
        </button>
      </div>
    </header>
  )
}

function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <div className={collapsed ? 'app-shell shell-collapsed' : 'app-shell'}>
      <div className={mobileOpen ? 'mobile-rail open' : 'mobile-rail'}>
        <WorkspaceRail
          collapsed={false}
          onToggle={() => setMobileOpen(false)}
          onNavigate={() => setMobileOpen(false)}
        />
        <button
          className="mobile-scrim"
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        />
      </div>
      <div className="desktop-rail">
        <WorkspaceRail collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} />
      </div>
      <div className="workarea">
        <div className="ambient-canvas" aria-hidden="true" />
        <TopBar onMenu={() => setMobileOpen(true)} />
        <main>{children}</main>
      </div>
      <SettingsModal />
      <ToastBanner />
    </div>
  )
}

function PageIntro({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return (
    <div className="page-intro">
      <div><h1>{title}</h1><p>{detail}</p></div>
      {action}
    </div>
  )
}

function Overview() {
  const { data, refresh, refreshing } = useMeetingsRefresh('Indexing status')
  const navigate = useNavigate()
  const collections = useWorkspaceStore((state) => state.collections)
  const askQuestion = useWorkspaceStore((state) => state.askQuestion)
  const thinking = useWorkspaceStore((state) => state.thinking)
  const [heroPrompt, setHeroPrompt] = useState('')

  const meetings = data?.items || []
  const ready = meetings.filter((meeting) => meeting.indexing_status === 'ready').length
  const inProgress = meetings.filter(
    (meeting) => meeting.indexing_status === 'pending' || meeting.indexing_status === 'processing'
  ).length
  const failed = meetings.filter((meeting) => meeting.indexing_status === 'failed').length
  const totalChunks = meetings.reduce((sum, meeting) => sum + (meeting.chunk_count ?? 0), 0)
  const totalBytes = meetings.reduce((sum, meeting) => sum + (meeting.file_size ?? 0), 0)
  const coverage = meetings.length ? Math.round((ready / meetings.length) * 100) : 0

  function launchAsk(prompt: string) {
    const cleaned = prompt.trim()
    if (!cleaned) return
    setHeroPrompt('')
    void askQuestion(cleaned)
    navigate('/chat')
  }

  function handleHeroSubmit(event: FormEvent) {
    event.preventDefault()
    launchAsk(heroPrompt)
  }

  const readyPct = meetings.length ? (ready / meetings.length) * 100 : 0
  const processingPct = meetings.length ? (inProgress / meetings.length) * 100 : 0
  const failedPct = meetings.length ? (failed / meetings.length) * 100 : 0

  return (
    <div className="page overview-page">
      <AiAgentBackdrop />
      {/* Editorial Hero Section */}
      <motion.section
        className="overview-hero"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: 'easeOut' }}
      >
        <div className="hero-grid-bg" aria-hidden="true" />
        <div className="hero-content">
          <div className="hero-eyebrow">
            <span className={`eyebrow-dot ${inProgress > 0 ? 'active' : ''}`} />
            <span>
              {meetings.length
                ? `${ready} of ${meetings.length} transcripts indexed · ${totalChunks} chunks ready`
                : 'Evidence workspace · Ready for your first transcript'}
            </span>
          </div>

          <h1 className="hero-title">
            {greetingForHour()}.{' '}
            <span className="hero-title-sand">Turn meeting transcripts into cited answers.</span>
          </h1>

          <p className="hero-subtitle">
            Surface decisions, owners, deadlines, and open risks across your meeting library — grounded strictly in retrieved transcript passages.
          </p>

          <form className="hero-ask-form" onSubmit={handleHeroSubmit}>
            <Sparkles size={17} className="hero-ask-icon" aria-hidden="true" />
            <input
              value={heroPrompt}
              onChange={(event) => setHeroPrompt(event.target.value)}
              placeholder="Ask anything across your meetings..."
              aria-label="Quick question"
            />
            <button
              type="submit"
              className="primary-action hero-ask-submit"
              disabled={!heroPrompt.trim() || thinking}
            >
              Ask <ArrowUpRight size={15} />
            </button>
          </form>

          <div className="hero-footer-bar">
            <div className="hero-chips" aria-label="Quick prompts">
              {[
                'Summarize the key decisions',
                'Who owns the next actions?',
                'What risks were raised?',
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="hero-chip"
                  disabled={thinking}
                  onClick={() => launchAsk(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>
            <div className="hero-links">
              <Link to="/meetings" className="secondary-action">
                <Upload size={14} /> Upload transcript
              </Link>
            </div>
          </div>
        </div>

        {/* Sand Architectural Telemetry Showcase */}
        <Link className="hero-visual" to="/chat" aria-label="Open Ask workspace">
          <div className="hero-visual-top">
            <span>Evidence engine</span>
            <span className="citation-badge">[S1] Cited</span>
          </div>

          <div className="hero-orbital" aria-hidden="true">
            <div className="orbital-ring outer" />
            <div className="orbital-ring inner" />
            <div className="orbital-core">
              <BookOpenText size={24} />
            </div>
          </div>

          <div className="hero-visual-stats">
            <div className="coverage-row">
              <span>Indexed coverage</span>
              <strong>{coverage}%</strong>
            </div>
            <div className="coverage-track" aria-hidden="true">
              <div className="coverage-fill" style={{ width: `${coverage}%` }} />
            </div>
            <div className="hero-visual-meta">
              <span>{totalChunks} passages</span>
              <span>TXT · MD · PDF · DOCX · VTT</span>
            </div>
          </div>
        </Link>
      </motion.section>

      {/* 4-Card KPI Strip */}
      <motion.section
        className="overview-metrics"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.06, ease: 'easeOut' }}
      >
        <Link to="/meetings" className="metric-card">
          <div className="metric-head">
            <span>Total meetings</span>
            <FileText size={15} />
          </div>
          <strong>{meetings.length}</strong>
          <small>{totalBytes ? `${formatBytes(totalBytes)} stored` : 'No files uploaded yet'}</small>
        </Link>

        <Link to="/meetings" className="metric-card">
          <div className="metric-head">
            <span>Indexed &amp; ready</span>
            <ShieldCheck size={15} />
          </div>
          <strong>{ready}</strong>
          <small>{meetings.length ? `${coverage}% ready for retrieval` : 'Waiting for uploads'}</small>
        </Link>

        <Link to="/activity" className="metric-card">
          <div className="metric-head">
            <span>Evidence chunks</span>
            <Layers size={15} />
          </div>
          <strong>{totalChunks}</strong>
          <small>500-token indexed passages</small>
        </Link>

        <Link to="/collections" className="metric-card">
          <div className="metric-head">
            <span>Collections</span>
            <FolderKanban size={15} />
          </div>
          <strong>{collections.length}</strong>
          <small>{collections.length === 1 ? '1 active group' : `${collections.length} organized groups`}</small>
        </Link>
      </motion.section>

      {/* Bento Workspace Section */}
      <motion.section
        className="overview-bento"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.12, ease: 'easeOut' }}
      >
        <div className="recent-panel">
          <div className="panel-heading">
            <div><span>Library</span><strong>Recent meetings</strong></div>
            <div className="inline-actions">
              <Link to="/meetings" className="panel-link">
                View all <ArrowUpRight size={15} />
              </Link>
            </div>
          </div>

          {meetings.slice(0, 6).map((meeting) => (
            <div className="overview-meeting-row" key={meeting.id}>
              <Link className="overview-meeting-main" to={`/meetings?meeting=${meeting.id}`}>
                <div className="file-mark"><FileText size={16} /></div>
                <div className="overview-meeting-copy">
                  <strong>{meeting.title}</strong>
                  <span>
                    {meeting.file_name?.split('.').pop()?.toUpperCase() || 'TEXT'} · {formatBytes(meeting.file_size)}
                    {meeting.chunk_count ? ` · ${meeting.chunk_count} chunks` : ''}
                  </span>
                </div>
              </Link>
              <div className="overview-meeting-right">
                <span className={`status-dot ${statusTone(meeting.indexing_status)}`}>{meeting.indexing_status}</span>
                <button
                  type="button"
                  className="icon-button subtle"
                  aria-label={`Ask about ${meeting.title}`}
                  title={`Ask about ${meeting.title}`}
                  onClick={() => launchAsk(`Summarize "${meeting.title}" and list key decisions and action items.`)}
                >
                  <MessageSquareText size={14} />
                </button>
              </div>
            </div>
          ))}

          {!meetings.length && (
            <div className="overview-empty">
              <div className="empty-mark"><Upload size={20} /></div>
              <strong>Your meeting library is empty</strong>
              <span>Upload a TXT, MD, PDF, DOCX, or VTT transcript to start asking cited questions.</span>
              <Link to="/meetings" className="primary-action">
                <Plus size={15} /> Upload first transcript
              </Link>
            </div>
          )}
        </div>

        <div className="overview-side">
          <div className="pipeline-card">
            <div className="panel-heading">
              <div><span>Pipeline</span><strong>Indexing health</strong></div>
              <button
                type="button"
                className="icon-button subtle"
                aria-label="Refresh indexing status"
                disabled={refreshing}
                onClick={() => void refresh()}
              >
                <RefreshCw size={14} className={refreshing ? 'spinning' : ''} />
              </button>
            </div>
            <div className="pipeline-bar" aria-hidden="true">
              {readyPct > 0 && <span className="seg ready" style={{ width: `${readyPct}%` }} />}
              {processingPct > 0 && <span className="seg processing" style={{ width: `${processingPct}%` }} />}
              {failedPct > 0 && <span className="seg failed" style={{ width: `${failedPct}%` }} />}
            </div>
            <div className="pipeline-legend">
              <div><i className="dot ready" /><span>Ready</span><strong>{ready}</strong></div>
              <div><i className="dot processing" /><span>In progress</span><strong>{inProgress}</strong></div>
              <div><i className="dot failed" /><span>Failed</span><strong>{failed}</strong></div>
            </div>
            <Link to="/activity" className="panel-footer-link">
              Inspect indexing activity <ArrowUpRight size={14} />
            </Link>
          </div>

          <div className="shortcuts-card">
            <div className="panel-heading">
              <div><span>Workflows</span><strong>Quick actions</strong></div>
            </div>
            <div className="shortcut-list">
              <Link to="/meetings" className="shortcut-item">
                <div className="shortcut-icon"><Upload size={15} /></div>
                <div>
                  <strong>Add transcript</strong>
                  <span>Upload files or paste raw text</span>
                </div>
                <ArrowUpRight size={15} className="shortcut-arrow" />
              </Link>
              <Link to="/search" className="shortcut-item">
                <div className="shortcut-icon"><Search size={15} /></div>
                <div>
                  <strong>Search library</strong>
                  <span>Find names, topics, and quotes</span>
                </div>
                <ArrowUpRight size={15} className="shortcut-arrow" />
              </Link>
              <Link to="/collections" className="shortcut-item">
                <div className="shortcut-icon"><FolderKanban size={15} /></div>
                <div>
                  <strong>Organize collections</strong>
                  <span>Group meetings by project</span>
                </div>
                <ArrowUpRight size={15} className="shortcut-arrow" />
              </Link>
            </div>
          </div>
        </div>
      </motion.section>
    </div>
  )
}

function ChatPage() {
  const question = useWorkspaceStore((state) => state.question)
  const history = useWorkspaceStore((state) => state.history)
  const sources = useWorkspaceStore((state) => state.sources)
  const selectedSource = useWorkspaceStore((state) => state.selectedSource)
  const thinking = useWorkspaceStore((state) => state.thinking)
  const autoSendPrompts = useWorkspaceStore((state) => state.autoSendPrompts)
  const setQuestion = useWorkspaceStore((state) => state.setQuestion)
  const setSelectedSource = useWorkspaceStore((state) => state.setSelectedSource)
  const askQuestion = useWorkspaceStore((state) => state.askQuestion)
  const clearChat = useWorkspaceStore((state) => state.clearChat)
  const showToast = useWorkspaceStore((state) => state.showToast)

  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [attaching, setAttaching] = useState(false)
  const threadEndRef = useRef<HTMLDivElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const attachInputRef = useRef<HTMLInputElement | null>(null)
  const queryClient = useQueryClient()
  const { data } = useMeetings()

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [history.length, thinking])

  function ask(event: FormEvent) {
    event.preventDefault()
    void askQuestion(question)
  }

  async function attachTranscript(file: File | null) {
    if (!file || attaching) return
    setAttaching(true)
    const body = new FormData()
    body.append('file', file)
    try {
      const created = await api<Meeting>('/meetings/upload', { method: 'POST', body })
      await queryClient.invalidateQueries({ queryKey: ['meetings'] })
      showToast(`Uploaded "${created.title}". Indexing has started.`, 'success')
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Upload failed.', 'error')
    } finally {
      setAttaching(false)
      if (attachInputRef.current) attachInputRef.current.value = ''
    }
  }

  async function copyMessage(message: ChatMessage) {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopiedId(message.id)
      showToast('Copied answer to clipboard.', 'success')
      window.setTimeout(() => setCopiedId((current) => (current === message.id ? null : current)), 1600)
    } catch {
      showToast('Could not access clipboard.', 'error')
    }
  }

  async function copyConversation() {
    if (!history.length) return
    const formatted = history
      .map((item) => `${item.role === 'user' ? 'You' : 'Assistant'}:\n${item.content}`)
      .join('\n\n---\n\n')
    try {
      await navigator.clipboard.writeText(formatted)
      showToast('Conversation copied to clipboard.', 'success')
    } catch {
      showToast('Could not access clipboard.', 'error')
    }
  }

  function exportMarkdown() {
    if (!history.length) return
    const lines = [
      '# Meeting Research Conversation',
      '',
      ...history.flatMap((item) => [
        `## ${item.role === 'user' ? 'Question' : 'Answer'}`,
        '',
        item.content,
        '',
      ]),
    ]
    if (sources.length) {
      lines.push('## Retrieved Sources', '')
      for (const source of sources) {
        lines.push(`- **${source.source_id}** — ${source.meeting_title} (Meeting #${source.meeting_id})`)
        if (source.excerpt) lines.push(`  > ${source.excerpt.replace(/\n+/g, ' ')}`)
      }
      lines.push('')
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `meeting-research-${new Date().toISOString().slice(0, 10)}.md`
    anchor.click()
    URL.revokeObjectURL(url)
    showToast('Exported conversation as Markdown.', 'success')
  }

  return (
    <div className="chat-layout">
      <section className="conversation">
        <div className="chat-heading">
          <div><span>Active conversation</span><strong>Meeting research</strong></div>
          <div className="chat-heading-actions">
            {history.length > 0 && (
              <button
                type="button"
                className="ghost-action"
                disabled={thinking}
                onClick={() => {
                  clearChat()
                  showToast('Started a new conversation.')
                }}
              >
                <Plus size={14} /> New chat
              </button>
            )}
            <DropdownMenu
              label="Conversation options"
              trigger={<MoreHorizontal size={18} />}
              items={[
                {
                  label: 'New conversation',
                  icon: <Plus size={15} />,
                  disabled: !history.length || thinking,
                  onSelect: () => {
                    clearChat()
                    showToast('Started a new conversation.')
                  },
                },
                {
                  label: 'Request supporting evidence',
                  icon: <Sparkles size={15} />,
                  disabled: !history.length || thinking,
                  onSelect: () => void askQuestion('Show the supporting evidence excerpts for your last answer.'),
                },
                {
                  label: 'Copy conversation',
                  icon: <Copy size={15} />,
                  disabled: !history.length,
                  onSelect: () => void copyConversation(),
                },
                {
                  label: 'Export Markdown (.md)',
                  icon: <Download size={15} />,
                  disabled: !history.length,
                  onSelect: exportMarkdown,
                },
              ]}
            />
          </div>
        </div>
        <div className="chat-thread" role="log" aria-live="polite">
          {!history.length && !thinking && (
            <div className="chat-empty">
              <div className="empty-mark"><Search size={22} /></div>
              <h2>What happened, and why?</h2>
              <p>Ask for decisions, owners, deadlines, risks, or a concise synthesis.</p>
              <div className="prompt-grid">
                {['Summarize the key decisions', 'Who owns the next actions?', 'What risks were raised?'].map((prompt) => (
                  <button
                    type="button"
                    key={prompt}
                    onClick={() => {
                      if (autoSendPrompts) {
                        void askQuestion(prompt)
                      } else {
                        setQuestion(prompt)
                        textareaRef.current?.focus()
                      }
                    }}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}
          {history.map((message) => (
            <motion.div
              key={message.id}
              className={`thread-message ${message.role}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <div className="message-meta">
                <span>{message.role === 'user' ? 'You' : 'Assistant'}</span>
                {message.role === 'assistant' && (
                  <button
                    type="button"
                    className="message-copy"
                    aria-label="Copy answer"
                    title="Copy answer"
                    onClick={() => void copyMessage(message)}
                  >
                    {copiedId === message.id ? <Check size={13} /> : <Copy size={13} />}
                  </button>
                )}
              </div>
              <p>{message.content}</p>
            </motion.div>
          ))}
          {thinking && (
            <motion.div
              className="thread-message assistant thinking-card"
              role="status"
              aria-live="polite"
              aria-label="Generating answer"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <div className="thinking-header">
                <div className="thinking-logo" aria-hidden="true">
                  <span className="thinking-ring" />
                  <span className="thinking-core">
                    <BookOpenText size={15} />
                  </span>
                </div>
                <div className="thinking-copy">
                  <span className="thinking-role">Assistant</span>
                  <div className="thinking-status">
                    <span className="thinking-label">Thinking &amp; retrieving evidence</span>
                    <span className="thinking-dots" aria-hidden="true">
                      <i /><i /><i />
                    </span>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
          <div ref={threadEndRef} />
        </div>
        <form className="composer" onSubmit={ask}>
          <textarea
            ref={textareaRef}
            value={question}
            maxLength={4000}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                event.currentTarget.form?.requestSubmit()
              }
            }}
            placeholder="Ask about your meetings..."
            aria-label="Question"
          />
          <div className="composer-tools">
            <input
              ref={attachInputRef}
              hidden
              type="file"
              accept=".txt,.md,.pdf,.docx,.vtt"
              onChange={(event) => void attachTranscript(event.target.files?.[0] || null)}
            />
            <button
              type="button"
              className="icon-button"
              aria-label="Upload a transcript"
              title="Upload and index a transcript"
              disabled={attaching}
              onClick={() => attachInputRef.current?.click()}
            >
              {attaching ? <RefreshCw size={16} className="spinning" /> : <Paperclip size={17} />}
            </button>
            <span>{question.length}/4000</span>
            <button type="submit" className="send-button" disabled={!question.trim() || thinking}>
              Ask <ArrowUpRight size={15} />
            </button>
          </div>
        </form>
      </section>
      <aside className="evidence-panel">
        <div className="evidence-heading">
          <div><span>Evidence</span><strong>{sources.length} sources</strong></div>
          <span className="evidence-live">Live</span>
        </div>
        {selectedSource && (
          <div className="source-detail">
            <div className="source-detail-top">
              <span className="source-id">{selectedSource.source_id}</span>
              <Link className="text-link" to={`/meetings?meeting=${selectedSource.meeting_id}`}>
                Open meeting <ArrowUpRight size={13} />
              </Link>
            </div>
            <h3>{selectedSource.meeting_title}</h3>
            {selectedSource.excerpt && <p>{selectedSource.excerpt}</p>}
            {selectedSource.chunk_index !== undefined && (
              <span className="chunk-label">Transcript chunk {selectedSource.chunk_index + 1}</span>
            )}
          </div>
        )}
        <div className="source-list">
          {sources.map((source) => (
            <button
              type="button"
              key={source.source_id}
              onClick={() => setSelectedSource(source)}
              className={selectedSource?.source_id === source.source_id ? 'source-card active' : 'source-card'}
            >
              <span>{source.source_id}</span>
              <strong>{source.meeting_title}</strong>
              <small>Meeting {source.meeting_id}</small>
            </button>
          ))}
          {!sources.length && (
            <div className="source-empty">
              <FileText size={18} />
              <strong>Waiting for evidence</strong>
              <span>Ask a question to retrieve transcript passages.</span>
            </div>
          )}
        </div>
        <div className="library-mini">
          <div><span>Library</span><strong>{data?.items.length || 0} meetings</strong></div>
          <Link to="/meetings">Manage</Link>
        </div>
      </aside>
    </div>
  )
}

function MeetingsPage() {
  const { data, refetch, refresh, refreshing } = useMeetingsRefresh('Meeting library')
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const setQuestion = useWorkspaceStore((state) => state.setQuestion)
  const removeMeetingFromAllCollections = useWorkspaceStore((state) => state.removeMeetingFromAllCollections)
  const showToast = useWorkspaceStore((state) => state.showToast)

  const meetings = data?.items || []
  const [createMode, setCreateMode] = useState<'upload' | 'paste'>('upload')
  const [file, setFile] = useState<File | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [pasteTitle, setPasteTitle] = useState('')
  const [pasteTranscript, setPasteTranscript] = useState('')
  const [status, setStatus] = useState('')
  const [uploading, setUploading] = useState(false)
  const [reindexingId, setReindexingId] = useState<number | null>(null)

  const selectedMeetingId = Number(searchParams.get('meeting')) || null
  const [editingMeetingId, setEditingMeetingId] = useState<number | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editTranscript, setEditTranscript] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [deleting, setDeleting] = useState(false)

  const selectedMeeting = meetings.find((meeting) => meeting.id === selectedMeetingId) || null
  const editing = selectedMeeting !== null && editingMeetingId === selectedMeeting.id
  const confirmDelete = selectedMeeting !== null && confirmDeleteId === selectedMeeting.id

  function selectMeeting(id: number | null) {
    setEditingMeetingId(null)
    setConfirmDeleteId(null)
    if (id) {
      setSearchParams({ meeting: String(id) }, { replace: true })
    } else {
      setSearchParams({}, { replace: true })
    }
  }

  async function upload(event: FormEvent) {
    event.preventDefault()
    if (!file) return
    setUploading(true)
    setStatus('Uploading and extracting transcript...')
    const body = new FormData()
    body.append('file', file)
    try {
      const created = await api<Meeting>('/meetings/upload', { method: 'POST', body })
      setStatus('Uploaded. Indexing has started.')
      setFile(null)
      await refetch()
      await queryClient.invalidateQueries({ queryKey: ['meetings'] })
      showToast(`Uploaded "${created.title}". Indexing started.`, 'success')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Upload failed.'
      setStatus(message)
      showToast(message, 'error')
    } finally {
      setUploading(false)
    }
  }

  async function createFromText(event: FormEvent) {
    event.preventDefault()
    if (!pasteTitle.trim() || !pasteTranscript.trim()) return
    setUploading(true)
    setStatus('Creating meeting and starting indexing...')
    try {
      const created = await api<Meeting>('/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: pasteTitle.trim(),
          transcript: pasteTranscript.trim(),
        }),
      })
      setPasteTitle('')
      setPasteTranscript('')
      setStatus('Created. Indexing has started.')
      await refetch()
      await queryClient.invalidateQueries({ queryKey: ['meetings'] })
      selectMeeting(created.id)
      showToast(`Created "${created.title}". Indexing started.`, 'success')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not create meeting.'
      setStatus(message)
      showToast(message, 'error')
    } finally {
      setUploading(false)
    }
  }

  async function reindex(id: number) {
    setReindexingId(id)
    try {
      await api(`/meetings/${id}/index`, { method: 'POST' })
      await refetch()
      showToast('Reindexing started.', 'success')
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Reindex failed.', 'error')
    } finally {
      setReindexingId(null)
    }
  }

  function startEdit(meeting: Meeting) {
    setEditTitle(meeting.title)
    setEditTranscript(meeting.transcript || '')
    setEditingMeetingId(meeting.id)
    setConfirmDeleteId(null)
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault()
    if (!selectedMeeting || !editTitle.trim() || !editTranscript.trim()) return
    setSavingEdit(true)
    try {
      await api<Meeting>(`/meetings/${selectedMeeting.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editTitle.trim(),
          transcript: editTranscript.trim(),
        }),
      })
      setEditingMeetingId(null)
      await refetch()
      await queryClient.invalidateQueries({ queryKey: ['meetings'] })
      showToast('Saved changes and queued reindexing.', 'success')
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Update failed.', 'error')
    } finally {
      setSavingEdit(false)
    }
  }

  async function handleDelete(meeting: Meeting) {
    setDeleting(true)
    try {
      await api(`/meetings/${meeting.id}`, { method: 'DELETE' })
      removeMeetingFromAllCollections(meeting.id)
      selectMeeting(null)
      await refetch()
      await queryClient.invalidateQueries({ queryKey: ['meetings'] })
      showToast(`Deleted "${meeting.title}".`, 'success')
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Delete failed.', 'error')
    } finally {
      setDeleting(false)
      setConfirmDeleteId(null)
    }
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragActive(false)
    const dropped = event.dataTransfer.files?.[0]
    if (dropped) {
      setFile(dropped)
      setStatus('')
    }
  }

  async function copyTranscript(meeting: Meeting) {
    if (!meeting.transcript) return
    try {
      await navigator.clipboard.writeText(meeting.transcript)
      showToast('Transcript copied to clipboard.', 'success')
    } catch {
      showToast('Could not access clipboard.', 'error')
    }
  }

  return (
    <div className="page meetings-page">
      <PageIntro
        title="Meeting library"
        detail="Upload transcripts, track indexing, and keep every source connected."
        action={
          <label className="primary-action">
            <Plus size={16} /> Add transcript
            <input
              hidden
              type="file"
              accept=".txt,.md,.pdf,.docx,.vtt"
              onChange={(event) => {
                const picked = event.target.files?.[0] || null
                if (picked) {
                  setCreateMode('upload')
                  selectMeeting(null)
                  setFile(picked)
                  setStatus('')
                }
                event.target.value = ''
              }}
            />
          </label>
        }
      />
      <div className="library-layout">
        <section className="library-table">
          <div className="table-toolbar">
            <div><strong>All meetings</strong><span>{meetings.length} records</span></div>
            <button
              className="icon-button"
              type="button"
              disabled={refreshing}
              onClick={() => void refresh()}
              aria-label="Refresh meetings"
              title="Refresh meetings"
            >
              <RefreshCw size={16} className={refreshing ? 'spinning' : ''} />
            </button>
          </div>
          <div className="meeting-table">
            <div className="table-head"><span>Meeting</span><span>Type</span><span>Status</span><span /></div>
            {meetings.map((meeting) => (
              <div
                className={selectedMeetingId === meeting.id ? 'table-row selected' : 'table-row'}
                key={meeting.id}
              >
                <button
                  className="meeting-name meeting-open"
                  type="button"
                  onClick={() => selectMeeting(meeting.id)}
                >
                  <div className="file-mark"><FileText size={16} /></div>
                  <div><strong>{meeting.title}</strong><span>{formatBytes(meeting.file_size)}</span></div>
                </button>
                <span>{meeting.file_name?.split('.').pop()?.toUpperCase() || 'TEXT'}</span>
                <span className={`status-pill ${statusTone(meeting.indexing_status)}`}>{meeting.indexing_status}</span>
                <button
                  className="secondary-action"
                  type="button"
                  onClick={() => void reindex(meeting.id)}
                  disabled={
                    reindexingId === meeting.id ||
                    meeting.indexing_status === 'pending' ||
                    meeting.indexing_status === 'processing'
                  }
                >
                  {reindexingId === meeting.id ? 'Queuing...' : 'Reindex'}
                </button>
              </div>
            ))}
            {!meetings.length && (
              <div className="empty-table">
                <Upload size={20} />
                <strong>Your library is empty</strong>
                <span>Select or paste a transcript to add the first meeting.</span>
              </div>
            )}
          </div>
        </section>
        {selectedMeeting ? (
          <aside className="transcript-card">
            <div className="panel-heading">
              <div><span>Stored transcript</span><strong>{selectedMeeting.title}</strong></div>
              <button
                className="icon-button"
                type="button"
                onClick={() => selectMeeting(null)}
                aria-label="Close transcript"
              >
                <X size={16} />
              </button>
            </div>
            <div className="transcript-meta">
              <span>{selectedMeeting.file_name || `Meeting #${selectedMeeting.id}`}</span>
              <span>{selectedMeeting.chunk_count ?? 0} chunks</span>
              <span className={`status-pill ${statusTone(selectedMeeting.indexing_status)}`}>
                {selectedMeeting.indexing_status}
              </span>
            </div>
            <div className="transcript-actions">
              <button
                type="button"
                className="ghost-action"
                onClick={() => {
                  setQuestion(`Summarize "${selectedMeeting.title}" and list key decisions and action items.`)
                  navigate('/chat')
                }}
              >
                <MessageSquareText size={13} /> Ask
              </button>
              <button
                type="button"
                className="ghost-action"
                onClick={() => void copyTranscript(selectedMeeting)}
                disabled={!selectedMeeting.transcript}
              >
                <Copy size={13} /> Copy
              </button>
              <button
                type="button"
                className="ghost-action"
                onClick={() => (editing ? setEditingMeetingId(null) : startEdit(selectedMeeting))}
              >
                <Pencil size={13} /> {editing ? 'Cancel' : 'Edit'}
              </button>
              {confirmDelete ? (
                <button
                  type="button"
                  className="danger-action"
                  disabled={deleting}
                  onClick={() => void handleDelete(selectedMeeting)}
                >
                  {deleting ? 'Deleting...' : 'Confirm'}
                </button>
              ) : (
                <button
                  type="button"
                  className="ghost-action danger"
                  onClick={() => setConfirmDeleteId(selectedMeeting.id)}
                >
                  <Trash2 size={13} /> Delete
                </button>
              )}
            </div>
            {editing ? (
              <form className="transcript-edit-form" onSubmit={saveEdit}>
                <label className="form-field">
                  <span>Title</span>
                  <input
                    value={editTitle}
                    maxLength={200}
                    onChange={(event) => setEditTitle(event.target.value)}
                    required
                  />
                </label>
                <label className="form-field grow">
                  <span>Transcript</span>
                  <textarea
                    value={editTranscript}
                    onChange={(event) => setEditTranscript(event.target.value)}
                    required
                  />
                </label>
                <div className="inline-actions">
                  <button
                    type="submit"
                    className="primary-action"
                    disabled={savingEdit || !editTitle.trim() || !editTranscript.trim()}
                  >
                    {savingEdit ? 'Saving...' : 'Save & reindex'}
                  </button>
                  <button type="button" className="ghost-action" onClick={() => setEditingMeetingId(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <pre className="transcript-body">
                {selectedMeeting.transcript || 'No extracted transcript text is available.'}
              </pre>
            )}
          </aside>
        ) : (
          <aside className="upload-card">
            <div className="panel-heading">
              <div><span>New record</span><strong>Add transcript</strong></div>
            </div>
            <div className="segmented-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={createMode === 'upload'}
                className={createMode === 'upload' ? 'segmented-tab active' : 'segmented-tab'}
                onClick={() => setCreateMode('upload')}
              >
                Upload file
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={createMode === 'paste'}
                className={createMode === 'paste' ? 'segmented-tab active' : 'segmented-tab'}
                onClick={() => setCreateMode('paste')}
              >
                Paste text
              </button>
            </div>
            {createMode === 'upload' ? (
              <form onSubmit={upload}>
                <label
                  className={`drop-zone ${file ? 'has-file' : ''} ${dragActive ? 'drag-active' : ''}`}
                  onDragOver={(event) => {
                    event.preventDefault()
                    setDragActive(true)
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                >
                  <input
                    hidden
                    type="file"
                    accept=".txt,.md,.pdf,.docx,.vtt"
                    onChange={(event) => {
                      setFile(event.target.files?.[0] || null)
                      setStatus('')
                    }}
                  />
                  {file ? (
                    <>
                      <FileText size={22} />
                      <strong>{file.name}</strong>
                      <span>{formatBytes(file.size)}</span>
                    </>
                  ) : (
                    <>
                      <Upload size={22} />
                      <strong>{dragActive ? 'Drop file to attach' : 'Drop or select a file'}</strong>
                      <span>TXT, MD, PDF, DOCX, VTT · 10 MB</span>
                    </>
                  )}
                </label>
                {file && (
                  <button
                    className="remove-file"
                    type="button"
                    onClick={() => setFile(null)}
                    aria-label="Remove file"
                  >
                    <X size={15} />
                  </button>
                )}
                <button className="primary-action upload-action" type="submit" disabled={!file || uploading}>
                  {uploading ? 'Uploading...' : 'Upload and index'} <ArrowUpRight size={15} />
                </button>
              </form>
            ) : (
              <form className="paste-form" onSubmit={createFromText}>
                <label className="form-field">
                  <span>Meeting title</span>
                  <input
                    value={pasteTitle}
                    maxLength={200}
                    placeholder="Q3 Architecture Review"
                    onChange={(event) => setPasteTitle(event.target.value)}
                    required
                  />
                </label>
                <label className="form-field">
                  <span>Transcript text</span>
                  <textarea
                    rows={7}
                    value={pasteTranscript}
                    placeholder="Paste meeting notes or transcript here..."
                    onChange={(event) => setPasteTranscript(event.target.value)}
                    required
                  />
                </label>
                <button
                  className="primary-action upload-action"
                  type="submit"
                  disabled={!pasteTitle.trim() || !pasteTranscript.trim() || uploading}
                >
                  {uploading ? 'Creating...' : 'Create and index'} <ArrowUpRight size={15} />
                </button>
              </form>
            )}
            {status && <p className="upload-status" role="status">{status}</p>}
          </aside>
        )}
      </div>
    </div>
  )
}

function CollectionsPage() {
  const { data } = useMeetings()
  const meetings = data?.items || []
  const navigate = useNavigate()
  const collections = useWorkspaceStore((state) => state.collections)
  const createCollection = useWorkspaceStore((state) => state.createCollection)
  const deleteCollection = useWorkspaceStore((state) => state.deleteCollection)
  const toggleMeetingInCollection = useWorkspaceStore((state) => state.toggleMeetingInCollection)
  const setQuestion = useWorkspaceStore((state) => state.setQuestion)
  const showToast = useWorkspaceStore((state) => state.showToast)

  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(collections[0]?.id || null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const selectedCollection = collections.find((col) => col.id === selectedId) || collections[0] || null

  function handleCreate(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    const created = createCollection(name, description)
    setName('')
    setDescription('')
    setCreating(false)
    setSelectedId(created.id)
    showToast(`Created collection "${created.name}".`, 'success')
  }

  return (
    <div className="page">
      <PageIntro
        title="Collections"
        detail="Group related meetings into focused workspaces for faster review."
        action={
          <button
            type="button"
            className="primary-action"
            onClick={() => setCreating((value) => !value)}
          >
            <Plus size={16} /> {creating ? 'Close form' : 'New collection'}
          </button>
        }
      />

      {creating && (
        <form className="collection-create-card" onSubmit={handleCreate}>
          <label className="form-field">
            <span>Collection name</span>
            <input
              value={name}
              maxLength={80}
              placeholder="Q4 Product Launch"
              onChange={(event) => setName(event.target.value)}
              required
            />
          </label>
          <label className="form-field">
            <span>Description (optional)</span>
            <input
              value={description}
              maxLength={180}
              placeholder="Planning syncs, launch readiness, and risk reviews"
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <div className="inline-actions">
            <button type="submit" className="primary-action" disabled={!name.trim()}>
              Create collection
            </button>
            <button type="button" className="ghost-action" onClick={() => setCreating(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {!collections.length ? (
        <div className="construction-panel">
          <FolderKanban size={26} />
          <strong>No collections yet</strong>
          <span>Create a collection to organize meetings by project, team, or milestone.</span>
          <button type="button" className="primary-action" onClick={() => setCreating(true)}>
            <Plus size={15} /> Create your first collection
          </button>
        </div>
      ) : (
        <div className="collections-layout">
          <div className="collections-list">
            {collections.map((collection) => {
              const validCount = collection.meetingIds.filter((id) =>
                meetings.some((meeting) => meeting.id === id)
              ).length
              const active = selectedCollection?.id === collection.id
              return (
                <button
                  type="button"
                  key={collection.id}
                  className={active ? 'collection-card active' : 'collection-card'}
                  onClick={() => {
                    setSelectedId(collection.id)
                    setConfirmDeleteId(null)
                  }}
                >
                  <div className="collection-card-top">
                    <FolderKanban size={16} />
                    <span>{validCount} {validCount === 1 ? 'meeting' : 'meetings'}</span>
                  </div>
                  <strong>{collection.name}</strong>
                  <p>{collection.description || 'No description provided.'}</p>
                </button>
              )
            })}
          </div>

          {selectedCollection && (
            <section className="collection-detail">
              <div className="collection-detail-head">
                <div>
                  <span>Collection</span>
                  <h2>{selectedCollection.name}</h2>
                  {selectedCollection.description && <p>{selectedCollection.description}</p>}
                </div>
                <div className="inline-actions">
                  <button
                    type="button"
                    className="primary-action"
                    onClick={() => {
                      const titles = meetings
                        .filter((m) => selectedCollection.meetingIds.includes(m.id))
                        .map((m) => m.title)
                      setQuestion(
                        titles.length
                          ? `Summarize the key decisions and action items across: ${titles.join(', ')}.`
                          : `Summarize key themes for ${selectedCollection.name}.`,
                      )
                      navigate('/chat')
                    }}
                  >
                    <MessageSquareText size={14} /> Ask
                  </button>
                  {confirmDeleteId === selectedCollection.id ? (
                    <button
                      type="button"
                      className="danger-action"
                      onClick={() => {
                        deleteCollection(selectedCollection.id)
                        setConfirmDeleteId(null)
                        showToast(`Deleted "${selectedCollection.name}".`, 'success')
                      }}
                    >
                      Confirm delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ghost-action danger"
                      onClick={() => setConfirmDeleteId(selectedCollection.id)}
                    >
                      <Trash2 size={14} /> Delete
                    </button>
                  )}
                </div>
              </div>

              <div className="collection-meetings">
                <div className="collection-section-label">Assign meetings from your library</div>
                {!meetings.length ? (
                  <div className="empty-state">
                    <strong>No meetings uploaded yet</strong>
                    <span>Add transcripts in Meetings to assign them to this collection.</span>
                  </div>
                ) : (
                  meetings.map((meeting) => {
                    const included = selectedCollection.meetingIds.includes(meeting.id)
                    return (
                      <div key={meeting.id} className="collection-meeting-row">
                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={included}
                            onChange={() => toggleMeetingInCollection(selectedCollection.id, meeting.id)}
                          />
                          <div>
                            <strong>{meeting.title}</strong>
                            <span>Meeting #{meeting.id} · {meeting.indexing_status}</span>
                          </div>
                        </label>
                        <Link className="secondary-action" to={`/meetings?meeting=${meeting.id}`}>
                          Inspect
                        </Link>
                      </div>
                    )
                  })
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  )
}

function SearchPage() {
  const [search, setSearch] = useState('')
  const navigate = useNavigate()
  const setQuestion = useWorkspaceStore((state) => state.setQuestion)
  const { data, isFetching } = useQuery({
    queryKey: ['meeting-search', search],
    queryFn: () => api<{ items: Meeting[] }>(
      search.trim() ? `/meetings?search=${encodeURIComponent(search.trim())}&limit=100` : '/meetings?limit=100'
    ),
  })
  const meetings = data?.items || []

  return (
    <div className="page">
      <PageIntro title="Search explorer" detail="Search titles and extracted transcript text across the meeting library." />
      <div className="search-field">
        <Search size={18} />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search decisions, owners, deadlines, or risks..."
        />
        {search && (
          <button
            type="button"
            className="search-clear"
            aria-label="Clear search"
            onClick={() => setSearch('')}
          >
            <X size={15} />
          </button>
        )}
        {isFetching && <span>Searching</span>}
      </div>
      <div className="search-results">
        {meetings.map((meeting) => (
          <article className="search-result" key={meeting.id}>
            <div className="file-mark"><FileText size={16} /></div>
            <div>
              <span>Meeting {meeting.id}</span>
              <strong>{meeting.title}</strong>
              <p>{meeting.transcript?.slice(0, 220) || 'No transcript text available.'}</p>
            </div>
            <div className="search-result-actions">
              <button
                type="button"
                className="primary-action"
                onClick={() => {
                  setQuestion(`What were the key takeaways from "${meeting.title}"?`)
                  navigate('/chat')
                }}
              >
                <MessageSquareText size={14} /> Ask
              </button>
              <Link to={`/meetings?meeting=${meeting.id}`} className="secondary-action">Open transcript</Link>
            </div>
          </article>
        ))}
        {!meetings.length && (
          <div className="empty-table">
            <Search size={20} />
            <strong>No matching meetings</strong>
            <span>Try a title or phrase from a stored transcript.</span>
          </div>
        )}
      </div>
    </div>
  )
}

function ActivityPage() {
  const { data, refetch, refresh, refreshing, lastSynced } = useMeetingsRefresh('Activity')
  const showToast = useWorkspaceStore((state) => state.showToast)
  const [filter, setFilter] = useState<'all' | 'ready' | 'processing' | 'failed'>('all')
  const [reindexingId, setReindexingId] = useState<number | null>(null)
  const meetings = data?.items || []

  const counts = {
    all: meetings.length,
    ready: meetings.filter((m) => m.indexing_status === 'ready').length,
    processing: meetings.filter((m) => m.indexing_status === 'pending' || m.indexing_status === 'processing').length,
    failed: meetings.filter((m) => m.indexing_status === 'failed').length,
  }

  const filtered = meetings.filter((meeting) => {
    if (filter === 'all') return true
    if (filter === 'processing') {
      return meeting.indexing_status === 'pending' || meeting.indexing_status === 'processing'
    }
    return meeting.indexing_status === filter
  })

  async function reindex(id: number) {
    setReindexingId(id)
    try {
      await api(`/meetings/${id}/index`, { method: 'POST' })
      await refetch()
      showToast('Reindexing started.', 'success')
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Reindex failed.', 'error')
    } finally {
      setReindexingId(null)
    }
  }

  return (
    <div className="page">
      <PageIntro
        title="Activity"
        detail="Current indexing and storage status across the meeting library."
        action={
          <button
            className="primary-action"
            type="button"
            disabled={refreshing}
            onClick={() => void refresh()}
          >
            <RefreshCw size={15} className={refreshing ? 'spinning' : ''} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        }
      />
      <div className="filter-bar" role="tablist" aria-label="Filter activity by status">
        {([
          ['all', 'All'],
          ['ready', 'Ready'],
          ['processing', 'In progress'],
          ['failed', 'Failed'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filter === key}
            className={filter === key ? 'filter-pill active' : 'filter-pill'}
            onClick={() => setFilter(key)}
          >
            {label} <span>{counts[key]}</span>
          </button>
        ))}
        {lastSynced && <span className="sync-stamp">Last synced {lastSynced}</span>}
      </div>
      <div className="activity-list">
        {filtered.map((meeting) => (
          <div className="activity-row" key={meeting.id}>
            <div className={`activity-mark ${statusTone(meeting.indexing_status)}`}>
              <Activity size={16} />
            </div>
            <Link className="activity-link" to={`/meetings?meeting=${meeting.id}`}>
              <strong>{meeting.title}</strong>
              <span>{meeting.indexing_error || `${meeting.chunk_count ?? 0} chunks indexed`}</span>
            </Link>
            <div className="activity-actions">
              <span className={`status-pill ${statusTone(meeting.indexing_status)}`}>
                {meeting.indexing_status}
              </span>
              <button
                type="button"
                className="secondary-action"
                disabled={
                  reindexingId === meeting.id ||
                  meeting.indexing_status === 'pending' ||
                  meeting.indexing_status === 'processing'
                }
                onClick={() => void reindex(meeting.id)}
              >
                {reindexingId === meeting.id ? 'Queuing...' : 'Reindex'}
              </button>
            </div>
          </div>
        ))}
        {!filtered.length && (
          <div className="empty-table">
            <Activity size={20} />
            <strong>No matching activity</strong>
            <span>
              {meetings.length ? 'Try another status filter.' : 'Upload a transcript to begin.'}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

function App() {
  const location = useLocation()
  return (
    <AppShell>
      <AnimatePresence mode="wait">
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
        >
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/chat" element={<ChatPage />} />
            <Route path="/meetings" element={<MeetingsPage />} />
            <Route path="/collections" element={<CollectionsPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/activity" element={<ActivityPage />} />
          </Routes>
        </motion.div>
      </AnimatePresence>
    </AppShell>
  )
}

export default App
