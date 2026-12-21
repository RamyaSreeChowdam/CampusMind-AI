import { useEffect, useState } from 'react'
import {
  Bell, Search, LayoutDashboard, ClipboardList, Plus, Building2, Bot,
  BarChart3, Users, Settings, LifeBuoy, ChevronDown, ChevronRight,
  ArrowUpRight, Clock3, CheckCircle2, CircleDot, AlertTriangle,
  MapPin, MoreHorizontal, X, Menu, GraduationCap, ShieldCheck, LogOut,
  Cpu, BrainCircuit, Radio, Zap, Volume2, VolumeX,
} from 'lucide-react'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer,
} from 'recharts'
import './App.css'

const departments = [
  { name: 'CSE', short: 'CS', color: '#7467df', icon: Cpu },
  { name: 'CSE (AI & ML)', short: 'AI', color: '#9d62d3', icon: BrainCircuit },
  { name: 'ECE', short: 'EC', color: '#38b6ab', icon: Radio },
  { name: 'EEE', short: 'EE', color: '#ed9e58', icon: Zap },
  { name: 'Data Science', short: 'DS', color: '#5e91dd', icon: BarChart3 },
]

const locations = [
  'Block 1', 'Block 2', 'Block 3', 'Block 4', 'Canteen',
]

const campusHighlights = [
  { title: 'Block 1', detail: 'Academic building', image: '/campus/block-1.jpg' },
  { title: 'Block 2', detail: 'Classrooms & labs', image: '/campus/block-2.jpg' },
  { title: 'Block 3', detail: 'Departments & labs', image: '/campus/block-3.jpg' },
  { title: 'Block 4', detail: 'Lecture facilities', image: '/campus/block-4.jpg' },
  { title: 'Canteen', detail: 'Student dining', image: '/campus/canteen.jpg' },
]

const navItems = [
  { label: 'Overview', icon: LayoutDashboard },
  { label: 'My Complaints', icon: ClipboardList },
  { label: 'Campus Map', icon: Building2 },
  { label: 'AI Insights', icon: Bot },
]

async function api(path, options = {}) {
  const token = localStorage.getItem('campusmind_token')
  const headers = { ...(options.headers || {}) }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(path, { ...options, headers })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(body.error || 'Request failed')
    error.status = response.status
    throw error
  }
  return body
}

function formatDateTime(value) {
  const date = value ? new Date(value) : null
  if (!date || Number.isNaN(date.getTime())) return 'Time unavailable'
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function latestComplaintUpdate(complaint) {
  const timeline = complaint.timeline || []
  return timeline[timeline.length - 1]
}

function playNotificationSound() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext
  if (!AudioContextClass) return
  const context = new AudioContextClass()
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.value = 880
  gain.gain.setValueAtTime(0.12, context.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.35)
  oscillator.connect(gain)
  gain.connect(context.destination)
  oscillator.start()
  oscillator.stop(context.currentTime + 0.35)
  oscillator.addEventListener('ended', () => context.close(), { once: true })
}

function App() {
  const [activeNav, setActiveNav] = useState('Overview')
  const [showReport, setShowReport] = useState(false)
  const [showAuth, setShowAuth] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [showNotifications, setShowNotifications] = useState(false)
  const [serverMessage, setServerMessage] = useState('')
  const [complaints, setComplaints] = useState([])
  const [notifications, setNotifications] = useState([])
  const [soundEnabled, setSoundEnabled] = useState(() => localStorage.getItem('campusmind_sound_enabled') !== 'false')
  const [stats, setStats] = useState({ total: 0, inProgress: 0, resolved: 0, attention: 0, trend: [] })
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('campusmind_user')
    return saved ? JSON.parse(saved) : null
  })
  const [tokenReady, setTokenReady] = useState(Boolean(localStorage.getItem('campusmind_token')))

  async function loadLiveData() {
    if (!localStorage.getItem('campusmind_token')) return
    try {
      const [complaintData, statsData, notificationData] = await Promise.all([
        api('/api/complaints'),
        api('/api/stats'),
        api('/api/notifications'),
      ])
      setComplaints(complaintData.complaints)
      setStats(statsData)
      setNotifications(notificationData.notifications)
    } catch (error) {
      if (error.status === 401) {
        localStorage.removeItem('campusmind_token')
        localStorage.removeItem('campusmind_user')
        setUser(null)
        setTokenReady(false)
        setShowAuth(true)
      } else {
        setServerMessage(error.message)
      }
    }
  }

  useEffect(() => {
    let active = true
    const check = () => fetch('/api/health')
      .then(async response => {
        const status = await response.json()
        if (active) setServerMessage(status.database === 'connected' ? '' : 'MongoDB is not connected. Configure MONGODB_URI in .env to enable accounts, complaints, and agents.')
      })
      .catch(() => {
        if (active) setServerMessage('Backend server is unavailable. Start both services with npm run dev.')
      })
    check()
    const timer = setInterval(check, 10000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    if (tokenReady) loadLiveData()
  }, [tokenReady])

  useEffect(() => {
    if (!tokenReady) return
    const events = new EventSource(`/api/events?token=${encodeURIComponent(localStorage.getItem('campusmind_token'))}`)
    events.addEventListener('complaint-created', loadLiveData)
    events.addEventListener('complaint-updated', loadLiveData)
    events.addEventListener('department-alert', () => {
      loadLiveData()
      if (soundEnabled) playNotificationSound()
    })
    return () => events.close()
  }, [tokenReady, soundEnabled])

  useEffect(() => {
    localStorage.setItem('campusmind_sound_enabled', String(soundEnabled))
  }, [soundEnabled])

  function handleAuthenticated(auth) {
    localStorage.setItem('campusmind_token', auth.token)
    localStorage.setItem('campusmind_user', JSON.stringify(auth.user))
    setUser(auth.user)
    setTokenReady(true)
    setShowAuth(false)
  }

  function logout() {
    localStorage.removeItem('campusmind_token')
    localStorage.removeItem('campusmind_user')
    setUser(null)
    setTokenReady(false)
    setComplaints([])
    setStats({ total: 0, inProgress: 0, resolved: 0, attention: 0 })
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'mobile-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><GraduationCap size={21} /></div>
          <div><strong>CampusMind</strong><span>AI</span></div>
        </div>
        <button className="report-button" onClick={() => tokenReady ? setShowReport(true) : setShowAuth(true)}>
          <Plus size={18} /> Report a Problem
        </button>
        <nav>
          <p className="nav-label">Workspace</p>
          {navItems.map(({ label, icon: Icon }) => (
            <button key={label} className={`nav-item ${activeNav === label ? 'active' : ''}`} onClick={() => setActiveNav(label)}>
              <Icon size={19} /><span>{label}</span>
            </button>
          ))}
          <p className="nav-label">Management</p>
          <button className="nav-item" onClick={() => setActiveNav('Departments')}><Users size={19} /><span>Departments</span></button>
          <button className="nav-item" onClick={() => setActiveNav('Analytics')}><BarChart3 size={19} /><span>Analytics</span></button>
        </nav>
        <div className="sidebar-footer">
          <button className="nav-item" onClick={() => setActiveNav('Help & Support')}><LifeBuoy size={19} /><span>Help & Support</span></button>
          <button className="nav-item" onClick={() => setActiveNav('Settings')}><Settings size={19} /><span>Settings</span></button>
          {user ? (
            <button className="profile profile-button" onClick={logout}>
              <div className="avatar">{user.name.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase()}</div>
              <div><strong>{user.name}</strong><span>{user.role}</span></div>
              <LogOut size={15} />
            </button>
          ) : (
            <button className="profile profile-button" onClick={() => setShowAuth(true)}>
              <div className="avatar"><Users size={15} /></div>
              <div><strong>Sign in</strong><span>Student / Staff</span></div>
              <ChevronRight size={15} />
            </button>
          )}
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <button className="menu-button" onClick={() => setMobileNav(!mobileNav)}><Menu size={21} /></button>
          <div className="search-box"><Search size={18} /><input aria-label="Search" value={searchTerm} onChange={event => setSearchTerm(event.target.value)} placeholder="Search complaints or locations..." /><kbd>⌘ K</kbd></div>
          <div className="top-actions">
            <button className="icon-button" aria-label="Notifications" onClick={() => setShowNotifications(!showNotifications)}><Bell size={19} /><i /></button>
            <button className="campus-select"><span className="campus-crest">C</span><span>College Campus</span><ChevronDown size={15} /></button>
          </div>
        </header>
        {showNotifications && <NotificationPanel
          notifications={notifications}
          soundEnabled={soundEnabled}
          onToggleSound={() => setSoundEnabled(enabled => !enabled)}
          onClose={() => setShowNotifications(false)}
        />}

        <div className="content">
          {serverMessage && <div className="database-warning"><AlertTriangle size={17}/><span>{serverMessage}</span></div>}
          {activeNav === 'Overview' ? (
          <>
          <section className="campus-hero">
            <img className="campus-hero-image" src="/campus/block-1.jpg" alt="" />
            <div className="campus-hero-shade" />
            <div className="campus-hero-content">
              <div className="campus-hero-copy">
                <p className="campus-hero-kicker"><i /> CAMPUSMIND AI <span>·</span> CAMPUS OPERATIONS</p>
                <h1>{user ? `Welcome, ${user.name.split(' ')[0]}` : 'A better campus starts with being heard'}</h1>
                <p>{user?.role === 'department' ? 'Report. Understand. Coordinate. Resolve.' : 'Report, track, and follow campus issues—all in one place.'}</p>
                <div className="campus-hero-tags"><span>REPORT</span><span>COORDINATE</span><span>RESOLVE</span></div>
              </div>
              <button className="primary-button" onClick={() => tokenReady ? setShowReport(true) : setShowAuth(true)}><Plus size={18} /> Report a Problem</button>
            </div>
            <div className="campus-hero-foot"><GraduationCap size={17} /><span>5 departments</span><i /><span>5 campus locations</span></div>
          </section>

          <section className="campus-gallery" aria-label="Explore campus locations">
            {campusHighlights.map((item, index) => (
              <article className="campus-gallery-card" key={item.title} style={{ '--gallery-index': index }}>
                <img src={item.image} alt={item.title} />
                <div className="campus-gallery-shade" />
                <div className="campus-gallery-content">
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <div><strong>{item.title}</strong><p>{item.detail}</p></div>
                </div>
              </article>
            ))}
          </section>

          <section className="department-strip" aria-label="College departments">
            {departments.map(({ name, color, icon: Icon }) => (
              <div className={`department-chip ${name === 'CSE' ? 'department-chip-primary' : ''}`} key={name}>
                <span className="department-logo" style={{ '--department-color': color }}><Icon size={17} strokeWidth={1.9} /></span>
                <strong>{name}</strong>
              </div>
            ))}
          </section>

          <section className="stats-grid">
            <StatCard title="Total complaints" value={stats.total} change="" icon={ClipboardList} tone="purple" />
            <StatCard title="In progress" value={stats.inProgress} change="" icon={Clock3} tone="amber" />
            <StatCard title="Resolved" value={stats.resolved} change="" icon={CheckCircle2} tone="green" />
            <StatCard title="Needs attention" value={stats.attention} change="" icon={AlertTriangle} tone="red" />
          </section>

          <section className="dashboard-grid">
            <div className="card chart-card">
              <div className="card-header">
                <div><h2>Complaint activity</h2><p>Based on recorded campus complaints</p></div>
              </div>
              <div className="legend"><span><i className="purple-dot" />New complaints</span><span><i className="teal-dot" />Resolved</span></div>
              <div className="chart">{stats.trend?.some(item => item.new || item.resolved) ? <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.trend} margin={{ top: 8, right: 5, left: -28, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf0f5" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill:'#8a91a5', fontSize:12 }} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill:'#8a91a5', fontSize:12 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="new" stroke="#7669dc" strokeWidth={2.5} fill="rgba(118,105,220,.08)" />
                  <Area type="monotone" dataKey="resolved" stroke="#38b6ab" strokeWidth={2.5} fill="transparent" />
                </AreaChart>
              </ResponsiveContainer> : <div className="chart-empty">No complaint activity recorded in the last seven days.</div>}</div>
            </div>

            <div className="card category-card">
              <div className="card-header"><div><h2>Departments</h2><p>Active responsibility areas</p></div></div>
              <div className="department-overview">
                {departments.map(({ name, color, icon: Icon }) => (
                  <div key={name}>
                    <span><i className="department-row-logo" style={{ '--department-color': color }}><Icon size={13} /></i>{name}</span>
                    <strong>{complaints.filter(item => item.department === name).length}</strong>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="card complaints-card">
            <div className="card-header">
              <div><h2>{user?.role === 'department' ? `${user.department} complaint queue` : 'Recent complaints'}</h2><p>{user?.role === 'department' ? 'Assigned reports and the latest student-facing updates' : 'Live activity from your campus'}</p></div>
              {complaints.length > 0 && <button className="link-button">View all <ArrowUpRight size={15} /></button>}
            </div>
            {complaints.length === 0 ? (
              <div className="empty-state">
                <div><ShieldCheck size={24} /></div>
                <strong>No complaints recorded</strong>
                <p>New reports will appear here in real time.</p>
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Complaint</th><th>Reported</th><th>Location</th><th>Department</th><th>Priority</th><th>Status</th><th>Latest update</th></tr></thead>
                  <tbody>{complaints.filter(item =>
                    `${item.title} ${item.location} ${item.department} ${item.status}`.toLowerCase().includes(searchTerm.toLowerCase())
                  ).map(item => (
                    <tr key={item.id}>
                      <td><div className="complaint-name"><div className="complaint-icon purple"><CircleDot size={16}/></div><div><strong>{item.title}</strong><span>{item.id}</span></div></div></td>
                      <td><time className="reported-time" dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time></td>
                      <td><span className="location"><MapPin size={14}/>{item.location}</span></td>
                      <td>{item.department}</td>
                      <td><span className={`priority ${item.priority.toLowerCase()}`}><i />{item.priority}</span></td>
                      <td><span className={`status ${item.status.toLowerCase().replaceAll(' ', '-')}`}><CircleDot size={13}/>{item.status}</span></td>
                      <td><div className="table-update"><strong>{latestComplaintUpdate(item)?.status || item.status}</strong><span>{formatDateTime(latestComplaintUpdate(item)?.at || item.updatedAt)}</span></div></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
          </>
          ) : (
            <WorkspacePage
              activeNav={activeNav}
              complaints={complaints}
              stats={stats}
              user={user}
              onReport={() => tokenReady ? setShowReport(true) : setShowAuth(true)}
              onRefresh={loadLiveData}
              onSignIn={() => setShowAuth(true)}
            />
          )}
        </div>
      </main>

      {showReport && <ReportModal onClose={() => setShowReport(false)} onSubmitted={loadLiveData} />}
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} onAuthenticated={handleAuthenticated} />}
    </div>
  )
}

function NotificationPanel({ notifications, soundEnabled, onToggleSound, onClose }) {
  return (
    <div className="notification-panel">
      <div className="notification-header"><div><strong>Notifications</strong><span>{notifications.filter(item => !item.read).length} unread</span></div><div className="notification-actions"><button aria-label={soundEnabled ? 'Turn off notification sound' : 'Turn on notification sound'} title={soundEnabled ? 'Turn off notification sound' : 'Turn on notification sound'} onClick={onToggleSound}>{soundEnabled ? <Volume2 size={16}/> : <VolumeX size={16}/>}</button><button aria-label="Close notifications" onClick={onClose}><X size={17}/></button></div></div>
      {notifications.length === 0 ? <div className="notification-empty">No notifications yet</div> : notifications.map(item => (
        <div className="notification-item" key={item.id}><div><CircleDot size={14}/></div><section><strong>{item.title}</strong><p>{item.message}</p><span>{new Date(item.at).toLocaleString()}</span></section></div>
      ))}
    </div>
  )
}

function WorkspacePage({ activeNav, complaints, stats, user, onReport, onRefresh, onSignIn }) {
  const [status, setStatus] = useState('')
  const [statusNote, setStatusNote] = useState('')
  const [statusError, setStatusError] = useState('')
  const [statusNotice, setStatusNotice] = useState('')
  const [answer, setAnswer] = useState('')
  const [selectedComplaint, setSelectedComplaint] = useState('')
  const [agentData, setAgentData] = useState({ agents: [], executions: [] })
  const [agentError, setAgentError] = useState('')
  const [asking, setAsking] = useState(false)

  useEffect(() => {
    if (activeNav !== 'AI Insights' || !user) return
    api('/api/agents')
      .then(data => {
        setAgentData(data)
        setAgentError('')
      })
      .catch(error => setAgentError(error.message))
  }, [activeNav, user])

  async function updateStatus(item) {
    if (!item) return
    if (!status || !statusNote.trim()) {
      setStatusError('Choose a status and add an update note for the student.')
      return
    }
    setStatusError('')
    setStatusNotice('')
    try {
      await api(`/api/complaints/${item.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, note: statusNote }),
      })
      setStatusNote('')
      setStatus('')
      setStatusNotice('Update published. The student has been notified.')
      await onRefresh()
    } catch (error) {
      setStatusError(error.message)
    }
  }

  async function verifyResolution(item, resolved) {
    try {
      await api(`/api/complaints/${item.id}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolved, comment: statusNote }),
      })
      setStatusNote('')
      await onRefresh()
    } catch (error) {
      alert(error.message)
    }
  }

  async function askAssistant(question) {
    setAsking(true)
    try {
      const result = await api('/api/insights/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      })
      setAnswer(result.answer)
      setAgentError('')
    } catch (error) {
      setAgentError(error.message)
    } finally {
      setAsking(false)
    }
  }

  const titleMap = {
    'My Complaints': 'My Complaints',
    'Campus Map': 'Campus Locations',
    'AI Insights': 'AI Operations',
    'Departments': 'Department Management',
    'Analytics': 'Campus Analytics',
    'Help & Support': 'Help & Support',
    'Settings': 'Settings',
  }

  const selectedComplaintData = complaints.find(item => item.id === selectedComplaint)

  return (
    <div className="workspace-page">
      <div className="workspace-heading"><div><p className="eyebrow">CAMPUS WORKSPACE</p><h1>{activeNav === 'Departments' && user?.role === 'department' ? `${user.department} Department Workspace` : titleMap[activeNav] || activeNav}</h1></div>{['My Complaints','Campus Map','Departments'].includes(activeNav) && <button className="primary-button workspace-action" onClick={onReport}><Plus size={17}/>Report problem</button>}</div>

      {activeNav === 'My Complaints' && (
        <div className="card complaints-card">
          {complaints.length === 0 ? (
            <div className="empty-state"><div><ClipboardList size={24}/></div><strong>No complaints submitted</strong><p>Your reports will appear here.</p></div>
          ) : (
            <div className="student-complaint-list">
              {complaints.map(item => {
                const update = latestComplaintUpdate(item)
                return (
                  <article className="student-complaint" key={item.id}>
                    <div className="student-complaint-heading">
                      <div><h2>{item.title}</h2><span>{item.id}</span></div>
                      <span className={`status ${item.status.toLowerCase().replaceAll(' ', '-')}`}>{item.status}</span>
                    </div>
                    <div className="student-complaint-details">
                      <div><span>Reported</span><strong>{formatDateTime(item.createdAt)}</strong></div>
                      <div><span>Location</span><strong>{item.location}</strong></div>
                      <div><span>Department</span><strong>{item.department}</strong></div>
                    </div>
                    <div className="student-latest-update">
                      <div className="student-update-icon"><Clock3 size={16}/></div>
                      <div>
                        <div className="student-update-heading"><strong>Latest update: {update?.status || item.status}</strong><time>{formatDateTime(update?.at || item.updatedAt)}</time></div>
                        <p>{update?.note || 'The department has not added an update note yet.'}</p>
                        {update?.actorName && <span>Updated by {update.actorName}</span>}
                      </div>
                    </div>
                    {item.status === 'Awaiting Student Confirmation' && user && (
                      <div className="verify-actions">
                        <span>The department marked this issue ready for confirmation.</span>
                        <button onClick={() => verifyResolution(item, true)}>Confirm resolved</button>
                        <button onClick={() => verifyResolution(item, false)}>Still an issue</button>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </div>
      )}

      {activeNav === 'Campus Map' && (
        <div className="location-grid">{campusHighlights.map(item => <article className="location-card" key={item.title}><img src={item.image} alt={item.title}/><div><strong>{item.title}</strong><p>{item.detail}</p><span>{complaints.filter(complaint => complaint.location.includes(item.title)).length} reported issues</span></div></article>)}</div>
      )}

      {activeNav === 'AI Insights' && (
        <>
          {!user ? (
            <div className="card ai-login"><Bot size={24}/><strong>Sign in to access AI Operations</strong><p>Agent runs and insights follow your account permissions.</p><button className="compact-button" onClick={onSignIn}>Sign in</button></div>
          ) : (
            <>
              <div className="ai-layout">
                <div className="card ai-chat">
                  <div className="card-header"><div><h2>Campus Operations Insights</h2><p>Answers are queried from current MongoDB complaint records</p></div><Bot size={20}/></div>
                  <div className="assistant-answer">{asking ? 'Checking current records…' : answer || 'Select a question to query live campus data.'}</div>
                  <div className="assistant-prompts">{['Which department has the highest workload?','Which complaints need urgent follow-up?','Summarize current campus issues'].map(question => <button key={question} onClick={() => askAssistant(question)}>{question}</button>)}</div>
                  {agentError && <p className="form-error">{agentError}</p>}
                  <p className="insight-disclaimer">Insights use database facts and deterministic rules; no external language model is configured.</p>
                </div>
                <div className="card ai-facts"><h2>Live facts</h2><strong>{complaints.length}</strong><p>complaints visible to your role</p><strong>{stats.resolved}</strong><p>verified closed complaints</p></div>
              </div>
              <section className="agent-section">
                <div className="agent-section-header"><div><h2>Agent operations</h2><p>Six specialist agents run when a complaint is submitted.</p></div><span className="database-live"><i/>MongoDB</span></div>
                {agentError && <p className="form-error">{agentError}</p>}
                <div className="agent-grid">
                  {agentData.agents.map(name => {
                    const latest = agentData.executions.find(item => item.agentName === name)
                    return <article className="card agent-card" key={name}>
                      <div className="agent-card-top"><span><Bot size={16}/></span><i className={latest?.status || 'idle'} /></div>
                      <strong>{name}</strong>
                      <p>{latest ? `${latest.status} · ${latest.complaintId}` : 'Waiting for a new complaint workflow'}</p>
                      {(latest?.output?.summary || latest?.output?.reason || latest?.output?.nextAction || latest?.output?.note) && <small>{latest.output.summary || latest.output.reason || latest.output.nextAction || latest.output.note}</small>}
                      {latest?.errorDetails && <small className="agent-failure">{latest.errorDetails}</small>}
                    </article>
                  })}
                </div>
                {agentData.executions.length > 0 && (
                  <div className="card agent-runs"><h3>Recent execution log</h3><div className="table-wrap"><table><thead><tr><th>Agent</th><th>Complaint</th><th>State</th><th>Duration</th><th>Time</th></tr></thead><tbody>{agentData.executions.slice(0,20).map(run=><tr key={run._id}><td>{run.agentName}</td><td>{run.complaintId}</td><td>{run.status}</td><td>{run.durationMs ?? '—'} ms</td><td>{new Date(run.timestamp).toLocaleString()}</td></tr>)}</tbody></table></div></div>
                )}
              </section>
            </>
          )}
        </>
      )}

      {activeNav === 'Departments' && (
        user?.role === 'department' ? (
          <section className="card department-queue">
            <div className="card-header">
              <div><h2>Assigned complaints</h2><p>{complaints.length} reports assigned to {user.department}</p></div>
              <button className="link-button" onClick={onRefresh}>Refresh queue <ArrowUpRight size={14}/></button>
            </div>
            {complaints.length === 0 ? (
              <div className="empty-state"><div><ClipboardList size={24}/></div><strong>No assigned complaints</strong><p>New reports routed to your department will appear here.</p></div>
            ) : (
              <div className="department-queue-list">
                {complaints.map(item => {
                  const update = latestComplaintUpdate(item)
                  return (
                    <article className="department-queue-item" key={item.id}>
                      <div className="department-queue-title"><div><strong>{item.title}</strong><span>{item.id}</span></div><span className={`status ${item.status.toLowerCase().replaceAll(' ', '-')}`}>{item.status}</span></div>
                      <div className="department-queue-details">
                        <span><strong>Reported</strong>{formatDateTime(item.createdAt)}</span>
                        <span><strong>Location</strong>{item.location}</span>
                        <span><strong>Priority</strong>{item.priority}</span>
                      </div>
                      <div className="department-queue-update"><Clock3 size={15}/><span><strong>Latest update: {update?.status || item.status}</strong><small>{update?.note || 'Add an update note when changing this complaint.'}</small><small>{formatDateTime(update?.at || item.updatedAt)}</small></span></div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        ) : (
          <div className="department-grid">{departments.map(department => { const assigned = complaints.filter(item => item.department === department.name); const DepartmentIcon = department.icon; return <article className="card department-card" key={department.name}><div className="department-card-head"><span className="department-logo" style={{ '--department-color': department.color }}><DepartmentIcon size={19} strokeWidth={1.9} /></span><strong>{department.name}</strong></div><div className="department-metrics"><div><strong>{assigned.length}</strong><span>Total</span></div><div><strong>{assigned.filter(item => item.status !== 'Closed').length}</strong><span>Open</span></div></div>{user?.role === 'admin' ? <button className="compact-button" onClick={onRefresh}>Refresh workload</button> : null}</article>})}</div>
        )
      )}

      {activeNav === 'Analytics' && (
        <div className="analytics-grid"><div className="card analytics-card"><h2>Complaint distribution</h2>{departments.map(department => { const count=complaints.filter(item=>item.department===department.name).length; return <div className="bar-row" key={department.name}><span>{department.name}</span><div><i style={{width:`${complaints.length ? count/complaints.length*100 : 0}%`,background:department.color}}/></div><strong>{count}</strong></div>})}</div><div className="card analytics-card"><h2>Resolution summary</h2><div className="analytics-number"><strong>{stats.resolved}</strong><span>Resolved</span></div><div className="analytics-number"><strong>{stats.attention}</strong><span>Needs attention</span></div></div></div>
      )}

      {(user?.role === 'department' || user?.role === 'admin') && ['Departments','Overview'].includes(activeNav) && complaints.length > 0 && (
        <section className="card status-manager">
          <div className="status-manager-heading"><h2>Post a student update</h2><p>Choose an assigned report, set its status, and explain what changed. The reporter receives a notification.</p></div>
          {selectedComplaintData && <p className="status-manager-selected"><strong>{selectedComplaintData.title}</strong><span>{selectedComplaintData.id} · Reported {formatDateTime(selectedComplaintData.createdAt)}</span></p>}
          <label>Complaint
            <select value={selectedComplaint} onChange={event => { setSelectedComplaint(event.target.value); setStatus(''); setStatusNote(''); setStatusError(''); setStatusNotice('') }}>
              <option value="">Select an assigned complaint</option>
              {complaints.map(item => <option value={item.id} key={item.id}>{item.id} — {item.title}</option>)}
            </select>
          </label>
          <label>New status
            <select value={status} onChange={event => { setStatus(event.target.value); setStatusError(''); setStatusNotice('') }}>
              <option value="">Choose status</option>
              <option>Assigned</option><option>In Progress</option><option>Awaiting Student Confirmation</option><option>Reopened</option><option>Needs Department Review</option>
            </select>
          </label>
          <label className="status-manager-note">Update for the student
            <textarea value={statusNote} onChange={event => { setStatusNote(event.target.value); setStatusError(''); setStatusNotice('') }} placeholder="Explain what has been checked, what is being done, or what happens next." rows="3" />
          </label>
          <button className="primary-button status-publish-button" disabled={!selectedComplaint || !status || !statusNote.trim()} onClick={() => updateStatus(selectedComplaintData)}>Publish update</button>
          {statusError && <p className="form-error status-feedback">{statusError}</p>}
          {statusNotice && <p className="status-success status-feedback">{statusNotice}</p>}
        </section>
      )}

      {activeNav === 'Settings' && <div className="card settings-card"><h2>Profile & preferences</h2>{user ? <div><p><strong>Name:</strong> {user.name}</p><p><strong>Email:</strong> {user.email}</p><p><strong>Role:</strong> {user.role}</p>{user.department && <p><strong>Department:</strong> {user.department}</p>}</div> : <p>Please sign in to manage profile settings.</p>}</div>}
      {activeNav === 'Help & Support' && <div className="card settings-card"><h2>Help & Support</h2><p>Use “Report a Problem” to submit a complaint. Authentication is required to preserve ownership and authorized status updates.</p><button className="compact-button" onClick={onSignIn}>Open sign-in</button></div>}
    </div>
  )
}

function StatCard({ title, value, icon: Icon, tone }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`}><Icon size={20}/></div>
      <div className="stat-main"><p>{title}</p><div><strong>{value}</strong></div></div>
      <button aria-label="More options"><MoreHorizontal size={17}/></button>
    </div>
  )
}

function ReportModal({ onClose, onSubmitted }) {
  const [description, setDescription] = useState('')
  const [department, setDepartment] = useState('AI recommended')
  const [location, setLocation] = useState('Block 1')
  const [priority, setPriority] = useState('AI recommended')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (!description.trim()) return setError('Please describe the issue.')
    setSubmitting(true)
    try {
      const form = new FormData()
      form.append('title', description.trim().slice(0, 70))
      form.append('description', description.trim())
      form.append('location', location)
      form.append('department', department)
      form.append('priority', priority)
      await api('/api/complaints', { method: 'POST', body: form })
      await onSubmitted()
      onClose()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="modal" onMouseDown={event => event.stopPropagation()} onSubmit={submit}>
        <div className="modal-header"><div><p className="eyebrow">NEW REQUEST</p><h2>Report a campus problem</h2></div><button type="button" onClick={onClose}><X size={20}/></button></div>
        <label>Problem description<textarea rows="4" value={description} onChange={event => setDescription(event.target.value)} placeholder="Describe what happened and where it occurred..." /></label>
        <div className="form-grid">
          <label>Department<select value={department} onChange={event => setDepartment(event.target.value)}><option>AI recommended</option>{departments.map(item => <option key={item.name}>{item.name}</option>)}</select></label>
          <label>Priority<select value={priority} onChange={event => setPriority(event.target.value)}><option>AI recommended</option><option>Critical</option><option>High</option><option>Medium</option><option>Low</option></select></label>
          <label>Location<select value={location} onChange={event => setLocation(event.target.value)}>{locations.map(item => <option key={item}>{item}</option>)}</select></label>
          <label>Room / Area<input placeholder="e.g. Room 204" /></label>
        </div>
        {error && <p className="form-error">{error}</p>}
        <div className="modal-actions"><button type="button" className="cancel-button" onClick={onClose}>Cancel</button><button type="submit" className="primary-button" disabled={submitting}>{submitting ? 'Submitting...' : 'Submit complaint'}</button></div>
      </form>
    </div>
  )
}

function AuthModal({ onClose, onAuthenticated }) {
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState('student')
  const [department, setDepartment] = useState('CSE')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const path = mode === 'login' ? '/api/auth/login' : '/api/auth/register'
      const body = mode === 'login'
        ? { email, password }
        : { name, email, password, role, department }
      const auth = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Authentication failed')
        return data
      })
      onAuthenticated(auth)
    } catch (authError) {
      setError(authError.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <aside className="auth-side">
        <div className="auth-brand"><div className="brand-mark"><GraduationCap size={22}/></div><strong>CampusMind <span>AI</span></strong></div>
        <div className="auth-side-copy">
          <p>SMART CAMPUS PLATFORM</p>
          <h1>Report. Track.<br/>Resolve.</h1>
          <span>One connected workspace for students, faculty, and departments.</span>
        </div>
        <div className="auth-campus-grid">
          {campusHighlights.slice(0, 4).map(item => <img key={item.title} src={item.image} alt={item.title}/>)}
        </div>
      </aside>
      <main className="auth-main">
        <button type="button" className="auth-close" onClick={onClose}><X size={19}/></button>
        <form className="auth-modal" onSubmit={submit}>
          <p className="eyebrow">{mode === 'login' ? 'CAMPUS PORTAL' : 'NEW ACCOUNT'}</p>
          <h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
          <p className="auth-description">{mode === 'login' ? 'Choose your workspace and sign in.' : 'Register for the role assigned to you.'}</p>
          {mode === 'register' && (
            <div className="role-picker">
              {[['student','Student'],['faculty','Faculty'],['department','Department'],['admin','Admin']].map(([value,label]) => (
                <button type="button" key={value} className={role === value ? 'selected' : ''} onClick={() => setRole(value)}>{label}</button>
              ))}
            </div>
          )}
          {mode === 'register' && <label>Full name<input value={name} onChange={event => setName(event.target.value)} required placeholder="Enter your name" /></label>}
          <label>Email address<input type="email" value={email} onChange={event => setEmail(event.target.value)} required placeholder="name@college.edu" /></label>
          <label>Password<input type="password" value={password} onChange={event => setPassword(event.target.value)} required minLength="6" placeholder="Minimum 6 characters" /></label>
          {mode === 'register' && ['faculty', 'department'].includes(role) && (
            <label>Department<select value={department} onChange={event => setDepartment(event.target.value)}>{departments.map(item => <option key={item.name}>{item.name}</option>)}</select></label>
          )}
          {error && <p className="form-error">{error}</p>}
          <button className="primary-button auth-submit" type="submit" disabled={busy}>{busy ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
          <button type="button" className="auth-switch" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>
            {mode === 'login' ? 'New to CampusMind? Create an account' : 'Already have an account? Sign in'}
          </button>
        </form>
      </main>
    </div>
  )
}

export default App
