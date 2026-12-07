import { useState, type FormEvent, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity, ArrowUpRight, BookOpenText, ChevronLeft, ChevronRight, FileText,
  FolderKanban, LayoutDashboard, Menu, MessageSquareText, MoreHorizontal,
  Paperclip, Plus, RefreshCw, Search, Settings, Upload, X,
} from 'lucide-react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'

type Meeting = {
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
type Source = {
  source_id: string
  meeting_id: number
  meeting_title: string
  chunk_index?: number
  excerpt?: string
}
type ChatMessage = { role: 'user' | 'assistant'; content: string }

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, options)
  const text = await response.text()
  const body = text ? JSON.parse(text) : {}
  if (!response.ok) throw new Error(body.detail || `Request failed (${response.status})`)
  return body as T
}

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

const navItems = [
  { label: 'Overview', icon: LayoutDashboard, to: '/' },
  { label: 'Ask', icon: MessageSquareText, to: '/chat' },
  { label: 'Meetings', icon: FileText, to: '/meetings' },
  { label: 'Collections', icon: FolderKanban, to: '/collections' },
  { label: 'Search', icon: Search, to: '/search' },
  { label: 'Activity', icon: Activity, to: '/activity' },
]

function formatBytes(bytes?: number | null) {
  if (!bytes) return 'No size'
  return bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`
}

function statusTone(status: string) {
  if (status === 'ready') return 'ready'
  if (status === 'failed') return 'failed'
  if (status === 'pending' || status === 'processing') return 'processing'
  return 'queued'
}

function WorkspaceRail({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <aside className={collapsed ? 'rail rail-collapsed' : 'rail'}>
      <div className="rail-brand">
        <div className="brand-glyph"><BookOpenText size={18} /></div>
        {!collapsed && <div><strong>Meeting Intelligence</strong><span>Evidence workspace</span></div>}
      </div>
      <nav className="rail-nav" aria-label="Primary navigation">
        {navItems.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'}
            className={({ isActive }) => `rail-link ${isActive ? 'active' : ''}`}
            title={collapsed ? item.label : undefined}>
            <item.icon size={18} strokeWidth={1.8} />
            {!collapsed && <span>{item.label}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="rail-footer">
        <button className="rail-link" type="button" title={collapsed ? 'Settings' : undefined}>
          <Settings size={18} strokeWidth={1.8} /> {!collapsed && <span>Settings</span>}
        </button>
        <button className="collapse-button" type="button" onClick={onToggle}
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}>
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>
    </aside>
  )
}

function TopBar({ onMenu }: { onMenu: () => void }) {
  const location = useLocation()
  const title = navItems.find((item) => item.to === location.pathname)?.label || 'Overview'
  return (
    <header className="topbar">
      <button className="mobile-menu" type="button" onClick={onMenu} aria-label="Open navigation"><Menu size={20} /></button>
      <div><span className="topbar-kicker">Workspace</span><strong>{title}</strong></div>
      <div className="topbar-actions">
        <button className="icon-button" type="button" aria-label="Search"><Search size={17} /></button>
        <button className="icon-button" type="button" aria-label="More options"><MoreHorizontal size={18} /></button>
        <div className="avatar">SR</div>
      </div>
    </header>
  )
}

function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  return (
    <div className="app-shell">
      <div className={mobileOpen ? 'mobile-rail open' : 'mobile-rail'}>
        <WorkspaceRail collapsed={false} onToggle={() => setMobileOpen(false)} />
        <button className="mobile-scrim" type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />
      </div>
      <div className="desktop-rail"><WorkspaceRail collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} /></div>
      <div className="workarea">
        <TopBar onMenu={() => setMobileOpen(true)} />
        <main>{children}</main>
      </div>
    </div>
  )
}

function PageIntro({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return <div className="page-intro"><div><h1>{title}</h1><p>{detail}</p></div>{action}</div>
}

function Overview() {
  const { data } = useMeetings()
  const meetings = data?.items || []
  const ready = meetings.filter((meeting) => meeting.indexing_status === 'ready').length
  return (
    <div className="page">
      <PageIntro title="Good afternoon" detail="The evidence in your meeting library is ready to inspect."
        action={<Link className="primary-action" to="/chat"><MessageSquareText size={16} /> Ask a question</Link>} />
      <section className="overview-grid">
        <div className="measure-strip">
          <div><span>Total meetings</span><strong>{meetings.length}</strong></div>
          <div><span>Indexed</span><strong>{ready}</strong></div>
          <div><span>In progress</span><strong>{meetings.length - ready}</strong></div>
        </div>
        <Link className="recent-panel" to="/meetings">
          <div className="panel-heading"><div><span>Library</span><strong>Recent meetings</strong></div><ArrowUpRight size={18} /></div>
          {meetings.slice(0, 5).map((meeting) => (
            <div className="meeting-row" key={meeting.id}>
              <div className="file-mark"><FileText size={16} /></div>
              <div><strong>{meeting.title}</strong><span>{formatBytes(meeting.file_size)}</span></div>
              <span className={`status-dot ${statusTone(meeting.indexing_status)}`}>{meeting.indexing_status}</span>
            </div>
          ))}
          {!meetings.length && <div className="empty-state"><Upload size={20} /><strong>No meetings yet</strong><span>Upload a transcript to begin indexing.</span></div>}
        </Link>
        <Link className="ask-panel" to="/chat">
          <div className="ask-orbit"><div><MessageSquareText size={22} /></div></div>
          <div><span>Grounded Q&amp;A</span><strong>Find an answer in every transcript</strong></div>
        </Link>
      </section>
    </div>
  )
}

function ChatPage() {
  const [question, setQuestion] = useState('')
  const [history, setHistory] = useState<ChatMessage[]>([])
  const [sources, setSources] = useState<Source[]>([])
  const [selectedSource, setSelectedSource] = useState<Source | null>(null)
  const [thinking, setThinking] = useState(false)
  const { data } = useMeetings()

  async function ask(event: FormEvent) {
    event.preventDefault()
    const prompt = question.trim()
    if (!prompt || thinking) return
    setThinking(true)
    setQuestion('')
    try {
      const response = await api<{ answer: string; sources: Source[] }>('/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: prompt, history: history.slice(-8) }),
      })
      setSources(response.sources)
      setSelectedSource(response.sources[0] || null)
      setHistory((current): ChatMessage[] => {
        const next: ChatMessage[] = [
          ...current,
          { role: 'user', content: prompt },
          { role: 'assistant', content: response.answer },
        ]
        return next.slice(-8)
      })
    } catch (error) {
      setHistory((current): ChatMessage[] => {
        const next: ChatMessage[] = [
          ...current,
          { role: 'user', content: prompt },
          { role: 'assistant', content: error instanceof Error ? error.message : 'The answer could not be generated.' },
        ]
        return next.slice(-8)
      })
      setSources([])
    } finally {
      setThinking(false)
    }
  }

  return (
    <div className="chat-layout">
      <section className="conversation">
        <div className="chat-heading"><div><span>Active conversation</span><strong>Meeting research</strong></div>
          <button className="icon-button" type="button" aria-label="Conversation options"><MoreHorizontal size={18} /></button></div>
        <div className="chat-thread" role="log" aria-live="polite">
          {!history.length && !thinking && (
            <div className="chat-empty">
              <div className="empty-mark"><Search size={22} /></div>
              <h2>What happened, and why?</h2>
              <p>Ask for decisions, owners, deadlines, risks, or a concise synthesis.</p>
              <div className="prompt-grid">
                {['Summarize the key decisions', 'Who owns the next actions?', 'What risks were raised?'].map((prompt) =>
                  <button type="button" key={prompt} onClick={() => setQuestion(prompt)}>{prompt}</button>)}
              </div>
            </div>
          )}
          {history.map((message, index) => (
            <motion.div key={`${message.role}-${index}`} className={`thread-message ${message.role}`}
              initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
              <span>{message.role === 'user' ? 'You' : 'Assistant'}</span><p>{message.content}</p>
            </motion.div>
          ))}
          {thinking && <div className="thinking"><span /><span /><span />Retrieving evidence</div>}
        </div>
        <form className="composer" onSubmit={ask}>
          <textarea value={question} onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit() } }}
            placeholder="Ask about your meetings..." aria-label="Question" />
          <div className="composer-tools">
            <button type="button" className="icon-button" aria-label="Attach a file"><Paperclip size={17} /></button>
            <span>{question.length}/4000</span>
            <button type="submit" className="send-button" disabled={!question.trim() || thinking}>Ask <ArrowUpRight size={15} /></button>
          </div>
        </form>
      </section>
      <aside className="evidence-panel">
        <div className="evidence-heading"><div><span>Evidence</span><strong>{sources.length} sources</strong></div><span className="evidence-live">Live</span></div>
        {selectedSource && <div className="source-detail">
          <span className="source-id">{selectedSource.source_id}</span>
          <h3>{selectedSource.meeting_title}</h3>
          {selectedSource.excerpt && <p>{selectedSource.excerpt}</p>}
          {selectedSource.chunk_index !== undefined && <span className="chunk-label">Transcript chunk {selectedSource.chunk_index + 1}</span>}
        </div>}
        <div className="source-list">
          {sources.map((source) => (
            <button type="button" key={source.source_id} onClick={() => setSelectedSource(source)}
              className={selectedSource?.source_id === source.source_id ? 'source-card active' : 'source-card'}>
              <span>{source.source_id}</span><strong>{source.meeting_title}</strong><small>Meeting {source.meeting_id}</small>
            </button>
          ))}
          {!sources.length && <div className="source-empty"><FileText size={18} /><strong>Waiting for evidence</strong><span>Ask a question to retrieve transcript passages.</span></div>}
        </div>
        <div className="library-mini"><div><span>Library</span><strong>{data?.items.length || 0} meetings</strong></div><Link to="/meetings">Manage</Link></div>
      </aside>
    </div>
  )
}

function MeetingsPage() {
  const { data, refetch, isFetching } = useMeetings()
  const queryClient = useQueryClient()
  const meetings = data?.items || []
  const [file, setFile] = useState<File | null>(null)
  const [status, setStatus] = useState('')
  const [uploading, setUploading] = useState(false)
  const [selectedMeetingId, setSelectedMeetingId] = useState<number | null>(null)
  const selectedMeeting = meetings.find((meeting) => meeting.id === selectedMeetingId) || null

  async function upload(event: FormEvent) {
    event.preventDefault()
    if (!file) return
    setUploading(true)
    setStatus('Uploading and extracting transcript...')
    const body = new FormData()
    body.append('file', file)
    try {
      await api('/meetings/upload', { method: 'POST', body })
      setStatus('Uploaded. Indexing has started.')
      setFile(null)
      await refetch()
      queryClient.invalidateQueries({ queryKey: ['meetings'] })
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Upload failed.')
    } finally {
      setUploading(false)
    }
  }

  async function reindex(id: number) {
    await api(`/meetings/${id}/index`, { method: 'POST' })
    await refetch()
  }

  return (
    <div className="page meetings-page">
      <PageIntro title="Meeting library" detail="Upload transcripts, track indexing, and keep every source connected."
        action={<label className="primary-action"><Plus size={16} /> Add transcript
          <input hidden type="file" accept=".txt,.md,.pdf,.docx,.vtt" onChange={(event) => setFile(event.target.files?.[0] || null)} /></label>} />
      <div className="library-layout">
        <section className="library-table">
          <div className="table-toolbar"><div><strong>All meetings</strong><span>{meetings.length} records</span></div>
            <button className="icon-button" type="button" onClick={() => refetch()} aria-label="Refresh meetings"><RefreshCw size={16} className={isFetching ? 'spinning' : ''} /></button></div>
          <div className="meeting-table">
            <div className="table-head"><span>Meeting</span><span>Type</span><span>Status</span><span /></div>
            {meetings.map((meeting) => (
              <div className="table-row" key={meeting.id}>
                <button className="meeting-name meeting-open" type="button" onClick={() => setSelectedMeetingId(meeting.id)}>
                  <div className="file-mark"><FileText size={16} /></div>
                  <div><strong>{meeting.title}</strong><span>{formatBytes(meeting.file_size)}</span></div>
                </button>
                <span>{meeting.file_name?.split('.').pop()?.toUpperCase() || 'Transcript'}</span>
                <span className={`status-pill ${statusTone(meeting.indexing_status)}`}>{meeting.indexing_status}</span>
                <button className="secondary-action" type="button" onClick={() => reindex(meeting.id)}
                  disabled={meeting.indexing_status === 'pending' || meeting.indexing_status === 'processing'}>Reindex</button>
              </div>
            ))}
            {!meetings.length && <div className="empty-table"><Upload size={20} /><strong>Your library is empty</strong><span>Select a transcript to add the first meeting.</span></div>}
          </div>
        </section>
        {selectedMeeting ? (
          <aside className="transcript-card">
            <div className="panel-heading">
              <div><span>Stored transcript</span><strong>{selectedMeeting.title}</strong></div>
              <button className="icon-button" type="button" onClick={() => setSelectedMeetingId(null)} aria-label="Close transcript"><X size={16} /></button>
            </div>
            <div className="transcript-meta">
              <span>{selectedMeeting.file_name || 'Transcript'}</span>
              <span>{selectedMeeting.chunk_count ?? 0} chunks</span>
              <span className={`status-pill ${statusTone(selectedMeeting.indexing_status)}`}>{selectedMeeting.indexing_status}</span>
            </div>
            <pre className="transcript-body">{selectedMeeting.transcript || 'No extracted transcript text is available.'}</pre>
          </aside>
        ) : (
          <aside className="upload-card">
            <div className="panel-heading"><div><span>New record</span><strong>Upload transcript</strong></div></div>
            <form onSubmit={upload}>
              <label className={file ? 'drop-zone has-file' : 'drop-zone'}>
                <input hidden type="file" accept=".txt,.md,.pdf,.docx,.vtt" onChange={(event) => setFile(event.target.files?.[0] || null)} />
                {file ? <><FileText size={22} /><strong>{file.name}</strong><span>{formatBytes(file.size)}</span></> :
                  <><Upload size={22} /><strong>Drop or select a file</strong><span>TXT, MD, PDF, DOCX, VTT · 10 MB</span></>}
              </label>
              {file && <button className="remove-file" type="button" onClick={() => setFile(null)} aria-label="Remove file"><X size={15} /></button>}
              <button className="primary-action upload-action" type="submit" disabled={!file || uploading}>{uploading ? 'Uploading...' : 'Upload and index'} <ArrowUpRight size={15} /></button>
            </form>
            {status && <p className="upload-status" role="status">{status}</p>}
          </aside>
        )}
      </div>
    </div>
  )
}

function SearchPage() {
  const [search, setSearch] = useState('')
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
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search decisions, owners, deadlines, or risks..." />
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
            <Link to="/meetings" className="secondary-action">Open library</Link>
          </article>
        ))}
        {!meetings.length && <div className="empty-table"><Search size={20} /><strong>No matching meetings</strong><span>Try a title or phrase from a stored transcript.</span></div>}
      </div>
    </div>
  )
}

function ActivityPage() {
  const { data, refetch, isFetching } = useMeetings()
  const meetings = data?.items || []
  return (
    <div className="page">
      <PageIntro title="Activity" detail="Current indexing and storage status across the meeting library."
        action={<button className="secondary-action" type="button" onClick={() => refetch()}><RefreshCw size={15} className={isFetching ? 'spinning' : ''} /> Refresh</button>} />
      <div className="activity-list">
        {meetings.map((meeting) => (
          <div className="activity-row" key={meeting.id}>
            <div className={`activity-mark ${statusTone(meeting.indexing_status)}`}><Activity size={16} /></div>
            <div><strong>{meeting.title}</strong><span>{meeting.indexing_error || `${meeting.chunk_count ?? 0} chunks indexed`}</span></div>
            <span className={`status-pill ${statusTone(meeting.indexing_status)}`}>{meeting.indexing_status}</span>
          </div>
        ))}
        {!meetings.length && <div className="empty-table"><Activity size={20} /><strong>No indexing activity</strong><span>Upload a transcript to begin.</span></div>}
      </div>
    </div>
  )
}

function PlaceholderPage({ title, detail }: { title: string; detail: string }) {
  return <div className="page placeholder-page"><PageIntro title={title} detail={detail} />
    <div className="construction-panel"><FolderKanban size={24} /><strong>Workspace under construction</strong><span>This view will connect to the meeting data and provider capabilities available in the API.</span></div></div>
}

function App() {
  const location = useLocation()
  return (
    <AppShell>
      <AnimatePresence mode="wait">
        <motion.div key={location.pathname} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }}>
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/chat" element={<ChatPage />} />
            <Route path="/meetings" element={<MeetingsPage />} />
            <Route path="/collections" element={<PlaceholderPage title="Collections" detail="Organize meetings into focused knowledge groups." />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/activity" element={<ActivityPage />} />
          </Routes>
        </motion.div>
      </AnimatePresence>
    </AppShell>
  )
}

export default App
