import { useEffect, useRef, useState } from 'react'
import {
  Bell, Search, LayoutDashboard, ClipboardList, Plus, Building2, Bot,
  BarChart3, Users, Settings, LifeBuoy, ChevronDown, ChevronRight,
  ArrowUpRight, Clock3, CheckCircle2, CircleDot, AlertTriangle,
  MapPin, MoreHorizontal, X, Menu, GraduationCap, ShieldCheck, LogOut,
  Cpu, BrainCircuit, Radio, Zap, Volume2, VolumeX, Home, Download, ArrowLeft,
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

const categories = [
  'General campus issue', 'Network connectivity', 'Water and sanitation',
  'Classroom technology', 'Electronics and lab equipment', 'Electrical equipment',
  'Campus facilities',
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
  let response
  try {
    response = await fetch(path, { ...options, headers })
  } catch {
    throw new Error(navigator.onLine
      ? 'Could not reach CampusMind. Your complaint was not submitted; please retry.'
      : 'You are offline. Your complaint was not submitted or saved locally; reconnect and retry.')
  }
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(body.error || 'Request failed')
    error.status = response.status
    throw error
  }
  return body
}

async function installApplication() {
  if (!installPrompt) return
  await installPrompt.prompt()
  await installPrompt.userChoice
  setInstallPrompt(null)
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
  gain.gain.setValueAtTime(0.3, context.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.55)
  oscillator.connect(gain)
  gain.connect(context.destination)
  context.resume().catch(() => {})
  oscillator.start()
  oscillator.stop(context.currentTime + 0.55)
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
  const [toastNotification, setToastNotification] = useState(null)
  const [selectedComplaintId, setSelectedComplaintId] = useState(() => new URLSearchParams(window.location.search).get('complaint') || '')
  const [pushStatus, setPushStatus] = useState('')
  const [installPrompt, setInstallPrompt] = useState(null)
  const searchInputRef = useRef(null)
  const playedNotificationIds = useRef(new Set())
  const pushMessageCleanup = useRef(null)
  const [liveTime, setLiveTime] = useState(() => new Date())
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
    events.addEventListener('notification', event => {
      const { notification } = JSON.parse(event.data)
      setNotifications(current => [notification, ...current.filter(item => item.id !== notification.id)].slice(0, 100))
      setToastNotification(notification)
      loadLiveData()
      if (notification.type === 'test' && notification.id) playedNotificationIds.current.add(notification.id)
      if (notification.id && !playedNotificationIds.current.has(notification.id)) {
        playedNotificationIds.current.add(notification.id)
        if (soundEnabled) playNotificationSound()
        if (document.hidden && 'Notification' in window && window.Notification.permission === 'granted') {
          new window.Notification(notification.title, {
            body: notification.message,
            icon: '/app-icon.svg',
            tag: notification.id,
            data: { complaintId: notification.complaintId },
          })
        }
      }
      api(`/api/notifications/${notification.id}/delivered`, { method: 'PATCH' })
        .catch(error => setServerMessage(error.message))
    })
    return () => events.close()
  }, [tokenReady, soundEnabled])

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(error => {
        setServerMessage(`Offline app shell could not be enabled: ${error.message}`)
      })
    }
    const handleInstallPrompt = event => {
      event.preventDefault()
      setInstallPrompt(event)
    }
    window.addEventListener('beforeinstallprompt', handleInstallPrompt)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt)
      pushMessageCleanup.current?.()
    }
  }, [])

  useEffect(() => {
    if (!selectedComplaintId || !user) return
    setActiveNav(user.role === 'department' ? 'Departments' : ['student', 'faculty'].includes(user.role) ? 'My Complaints' : 'Overview')
  }, [selectedComplaintId, user])

  useEffect(() => {
    localStorage.setItem('campusmind_sound_enabled', String(soundEnabled))
  }, [soundEnabled])

  useEffect(() => {
    const timer = setInterval(() => setLiveTime(new Date()), 30000)
    const focusSearch = event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', focusSearch)
    return () => {
      clearInterval(timer)
      window.removeEventListener('keydown', focusSearch)
    }
  }, [])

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
    setNotifications([])
    setSelectedComplaintId('')
    setToastNotification(null)
  }

  function navigateTo(page) {
    setActiveNav(page)
    setMobileNav(false)
  }

  async function openNotification(notification) {
    setToastNotification(null)
    setShowNotifications(false)
    const destination = user?.role === 'department' ? 'Departments' : ['student', 'faculty'].includes(user?.role) ? 'My Complaints' : 'Overview'
    navigateTo(destination)
    setSelectedComplaintId(notification.complaintId || '')
    if (notification.id) {
      try {
        await api(`/api/notifications/${notification.id}/read`, { method: 'PATCH' })
        setNotifications(current => current.map(item => item.id === notification.id ? { ...item, read: true, deliveryStatus: 'Read' } : item))
      } catch (error) {
        setServerMessage(error.message)
      }
    }
  }

  async function enablePushNotifications() {
    setPushStatus('Checking push notification setup…')
    try {
      if (!('Notification' in window) || !('serviceWorker' in navigator)) {
        throw new Error('Push notifications are not supported by this browser')
      }
      const configuration = await api('/api/notifications/push-config')
      if (!configuration.enabled) throw new Error('Push delivery is not configured by the administrator yet')
      const permission = await window.Notification.requestPermission()
      if (permission !== 'granted') throw new Error('Notification permission was not granted')
      const [firebaseApp, firebaseMessaging] = await Promise.all([
        import('firebase/app'),
        import('firebase/messaging'),
      ])
      if (!await firebaseMessaging.isSupported()) throw new Error('Push notifications are not supported in this browser')
      const app = firebaseApp.getApps()[0] || firebaseApp.initializeApp(configuration.config)
      const messaging = firebaseMessaging.getMessaging(app)
      const serviceWorkerRegistration = await navigator.serviceWorker.register(
        `/firebase/firebase-messaging-sw.js?config=${encodeURIComponent(JSON.stringify(configuration.config))}`,
      )
      const token = await firebaseMessaging.getToken(messaging, {
        vapidKey: configuration.vapidKey,
        serviceWorkerRegistration,
      })
      if (!token) throw new Error('Firebase did not return a device token')
      await api('/api/notifications/devices', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      pushMessageCleanup.current?.()
      pushMessageCleanup.current = firebaseMessaging.onMessage(messaging, payload => {
        loadLiveData()
        const notificationId = payload.data?.notificationId
        if (notificationId) {
          api(`/api/notifications/${notificationId}/delivered`, { method: 'PATCH' })
            .catch(error => setServerMessage(error.message))
        }
        if (notificationId && !playedNotificationIds.current.has(notificationId)) {
          playedNotificationIds.current.add(notificationId)
          if (soundEnabled) playNotificationSound()
          setToastNotification({
            id: notificationId,
            complaintId: payload.data?.complaintId,
            title: payload.data?.title || 'CampusMind alert',
            message: payload.data?.body || 'A complaint needs your attention.',
            priority: payload.data?.priority || 'Medium',
          })
        }
      })
      setPushStatus('Push notifications are enabled for this device.')
    } catch (error) {
      setPushStatus(error.message)
    }
  }

  async function sendTestNotification() {
    try {
      playNotificationSound()
      if ('Notification' in window && window.Notification.permission === 'granted') {
        new window.Notification('CampusMind test alert', { body: 'Your browser notification settings are working.', icon: '/app-icon.svg', tag: 'campusmind-test' })
      }
      await api('/api/notifications/test', { method: 'POST' })
      setPushStatus('Test alert sent. Push delivery may take a moment.')
    } catch (error) {
      setPushStatus(error.message)
    }
  }

  async function acknowledgeNotification(notification) {
    try {
      await api(`/api/notifications/${notification.id}/acknowledge`, { method: 'PATCH' })
      setNotifications(current => current.map(item => item.id === notification.id ? { ...item, read: true, deliveryStatus: 'Acknowledged', acknowledgedAt: new Date().toISOString() } : item))
      await loadLiveData()
    } catch (error) {
      setServerMessage(error.message)
    }
  }

  return (
    <div className="app-shell">
      {mobileNav && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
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
            <button key={label} className={`nav-item ${activeNav === label ? 'active' : ''}`} onClick={() => navigateTo(label)}>
              <Icon size={19} /><span>{label}</span>
            </button>
          ))}
          <button className={`nav-item ${showNotifications ? 'active' : ''}`} onClick={() => setShowNotifications(true)}>
            <Bell size={19} /><span>Notifications</span>
            {notifications.some(item => !item.read) && <b>{notifications.filter(item => !item.read).length}</b>}
          </button>
          <p className="nav-label">Management</p>
          <button className="nav-item" onClick={() => navigateTo('Departments')}><Users size={19} /><span>Departments</span></button>
          <button className="nav-item" onClick={() => navigateTo('Analytics')}><BarChart3 size={19} /><span>Analytics</span></button>
        </nav>
        <div className="sidebar-footer">
          <button className="nav-item" onClick={() => navigateTo('Help & Support')}><LifeBuoy size={19} /><span>Help & Support</span></button>
          <button className="nav-item" onClick={() => navigateTo('Settings')}><Settings size={19} /><span>Settings</span></button>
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
          <button className="menu-button" aria-label="Open navigation" onClick={() => setMobileNav(!mobileNav)}><Menu size={21} /></button>
          <div className="search-box"><Search size={18} /><input ref={searchInputRef} aria-label="Search" value={searchTerm} onChange={event => setSearchTerm(event.target.value)} placeholder="Search complaints or locations..." /><kbd>⌘ K</kbd></div>
          <div className="top-actions">
            <button className="icon-button" aria-label={`Notifications, ${notifications.filter(item => !item.read).length} unread`} onClick={() => setShowNotifications(!showNotifications)}><Bell size={19} />{notifications.some(item => !item.read) && <i />}{notifications.filter(item => !item.read).length > 0 && <span className="notification-count">{notifications.filter(item => !item.read).length}</span>}</button>
            {installPrompt && <button className="install-button" onClick={installApplication}><Download size={15}/><span>Install</span></button>}
            <button className="campus-select"><span className="campus-crest">C</span><span>College Campus</span><ChevronDown size={15} /></button>
            <button className="top-profile" onClick={() => user ? navigateTo('Settings') : setShowAuth(true)} aria-label={user ? `Open ${user.name}'s profile settings` : 'Sign in'}>
              <span className="avatar">{user ? user.name.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase() : <Users size={15}/>}</span>
              <span className="top-profile-copy"><strong>{user?.name || 'Sign in'}</strong><small>{user?.role || 'Student / Staff'}</small></span>
              <ChevronDown size={15}/>
            </button>
            {user && <button className="icon-button logout-button" aria-label="Sign out" title="Sign out" onClick={logout}><LogOut size={17}/></button>}
          </div>
        </header>
        {showNotifications && <NotificationPanel
          notifications={notifications}
          soundEnabled={soundEnabled}
          onToggleSound={() => setSoundEnabled(enabled => !enabled)}
          onTest={sendTestNotification}
          onEnablePush={enablePushNotifications}
          onOpen={openNotification}
          onAcknowledge={acknowledgeNotification}
          user={user}
          pushStatus={pushStatus}
          onClose={() => setShowNotifications(false)}
        />}
        {toastNotification && <button className={`notification-toast priority-${(toastNotification.priority || 'Medium').toLowerCase()}`} onClick={() => openNotification(toastNotification)}><strong>{toastNotification.title}</strong><span>{toastNotification.message}</span><small>{toastNotification.complaintId || 'Tap to view notification'}</small><span className="toast-dismiss" onClick={event => { event.stopPropagation(); setToastNotification(null) }}>Dismiss</span></button>}

        <div className="content">
          {serverMessage && <div className="database-warning"><AlertTriangle size={17}/><span>{serverMessage}</span></div>}
          {activeNav === 'Overview' ? (
          <>
          <section className="campus-hero">
            <img className="campus-hero-image" src="/campus/block-1.jpg" alt="" />
            <div className="campus-hero-shade" />
            <div className="campus-hero-content">
              <div className="campus-hero-copy">
                <p className="campus-hero-kicker"><i /> CAMPUSMIND AI <span>·</span> LIVE <b>{liveTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</b></p>
                <h1>{user ? `Welcome, ${user.name.split(' ')[0]}` : 'A better campus starts with being heard'}</h1>
                <p>{user?.role === 'department' ? 'Report. Understand. Coordinate. Resolve.' : 'Report, track, and follow campus issues—all in one place.'}</p>
                <div className="campus-hero-tags"><span>REPORT</span><span>COORDINATE</span><span>RESOLVE</span></div>
              </div>
              <button className="primary-button" onClick={() => tokenReady ? setShowReport(true) : setShowAuth(true)}><Plus size={18} /> Report a Problem</button>
            </div>
            <div className="campus-hero-foot"><GraduationCap size={17} /><span>5 departments</span><i /><span>5 campus locations</span></div>
          </section>

          <section className="campus-gallery" aria-label="Campus locations">
            {campusHighlights.map((item, index) => (
              <button
                type="button"
                className="campus-gallery-card"
                key={item.title}
                style={{ '--gallery-index': index }}
                onClick={() => { setSearchTerm(item.title); navigateTo('Overview') }}
              >
                <img src={item.image} alt={item.title}/>
                <span className="campus-gallery-shade"/>
                <span className="campus-gallery-content"><span>{String(index + 1).padStart(2, '0')}</span><span><strong>{item.title}</strong><p>{item.detail}</p></span></span>
              </button>
            ))}
          </section>

          <section className="stats-grid">
            <StatCard title="Total complaints" value={stats.total} change="" icon={ClipboardList} tone="purple" />
            <StatCard title="In progress" value={stats.inProgress} change="" icon={Clock3} tone="amber" />
            <StatCard title="Resolved" value={stats.resolved} change="" icon={CheckCircle2} tone="green" />
            <StatCard title="Needs attention" value={stats.attention} change="" icon={AlertTriangle} tone="red" />
            {['department', 'admin'].includes(user?.role) && <StatCard title="Overdue" value={stats.overdue || 0} change="" icon={Clock3} tone="red" />}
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
              {complaints.length > 0 && <button className="link-button" onClick={() => navigateTo(user?.role === 'department' ? 'Departments' : 'My Complaints')}>View all <ArrowUpRight size={15} /></button>}
            </div>
            {complaints.length === 0 ? (
              <div className="empty-state">
                <div><ShieldCheck size={24} /></div>
                <strong>No complaints recorded</strong>
                <p>New reports will appear here in real time.</p>
              </div>
            ) : (
              <>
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
              <div className="mobile-complaint-cards">
                {complaints.filter(item =>
                  `${item.title} ${item.location} ${item.department} ${item.status} ${item.category}`.toLowerCase().includes(searchTerm.toLowerCase())
                ).map(item => (
                  <button className="mobile-complaint-card" key={item.id} onClick={() => {
                    setSelectedComplaintId(item.id)
                    navigateTo(user?.role === 'department' ? 'Departments' : 'My Complaints')
                  }}>
                    <span className="mobile-complaint-card-head"><strong>{item.title}</strong><span className={`status ${item.status.toLowerCase().replaceAll(' ', '-')}`}>{item.status}</span></span>
                    <span className="mobile-complaint-id">{item.id}</span>
                    <span className="mobile-complaint-meta">{item.category} · {item.location}</span>
                    <span className="mobile-complaint-meta">{item.department} · {item.priority} · {formatDateTime(item.createdAt)}</span>
                    <span className="mobile-complaint-update">{latestComplaintUpdate(item)?.note || 'Waiting for an update'}</span>
                  </button>
                ))}
              </div>
              </>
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
              onBack={() => navigateTo('Overview')}
              selectedComplaintId={selectedComplaintId}
              soundEnabled={soundEnabled}
              onToggleSound={() => setSoundEnabled(enabled => !enabled)}
              onEnablePush={enablePushNotifications}
              pushStatus={pushStatus}
            />
          )}
        </div>
      </main>

      {showReport && <ReportModal onClose={() => setShowReport(false)} onSubmitted={loadLiveData} />}
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} onAuthenticated={handleAuthenticated} />}
      <nav className="mobile-bottom-nav" aria-label="Primary navigation">
        <button className={activeNav === 'Overview' ? 'active' : ''} onClick={() => navigateTo('Overview')}><Home size={18}/><span>Home</span></button>
        <button className={activeNav === 'My Complaints' || activeNav === 'Departments' ? 'active' : ''} onClick={() => navigateTo(user?.role === 'department' ? 'Departments' : 'My Complaints')}><ClipboardList size={18}/><span>{user?.role === 'department' ? 'Queue' : 'Reports'}</span></button>
        <button onClick={() => tokenReady ? setShowReport(true) : setShowAuth(true)}><Plus size={19}/><span>Report</span></button>
        <button className={showNotifications ? 'active' : ''} onClick={() => setShowNotifications(!showNotifications)}><Bell size={18}/><span>Alerts</span>{notifications.some(item => !item.read) && <i/>}</button>
      </nav>
    </div>
  )
}

function NotificationPanel({ notifications, soundEnabled, onToggleSound, onTest, onEnablePush, onOpen, onAcknowledge, pushStatus, user, onClose }) {
  return (
    <div className="notification-panel">
      <div className="notification-header"><div><strong>Notifications</strong><span>{notifications.filter(item => !item.read).length} unread</span></div><div className="notification-actions"><button aria-label={soundEnabled ? 'Turn off notification sound' : 'Turn on notification sound'} title={soundEnabled ? 'Turn off notification sound' : 'Turn on notification sound'} onClick={onToggleSound}>{soundEnabled ? <Volume2 size={16}/> : <VolumeX size={16}/>}</button><button aria-label="Close notifications" onClick={onClose}><X size={17}/></button></div></div>
      <div className="notification-preferences"><button onClick={onEnablePush}>Enable push on this device</button><button onClick={onTest}>Test alert</button></div>
      {pushStatus && <p className="notification-feedback" role="status">{pushStatus}</p>}
      {notifications.length === 0 ? <div className="notification-empty">No notifications yet</div> : notifications.map(item => (
        <article className={`notification-item priority-${(item.priority || 'Medium').toLowerCase()}`} key={item.id}>
          <button className="notification-open" onClick={() => onOpen(item)}>
            <span className="notification-icon"><CircleDot size={14}/></span>
            <section><strong>{item.title}</strong><p>{item.message}</p><span>{new Date(item.at).toLocaleString()} · {item.deliveryStatus || 'Pending'}</span></section>
          </button>
          {item.complaintId && !['Acknowledged', 'Closed'].includes(item.deliveryStatus) && ['department', 'admin'].includes(user?.role) &&
            ['complaint_assigned', 'department_reminder', 'complaint_escalation'].includes(item.type) &&
            <button className="notification-acknowledge" onClick={() => onAcknowledge(item)}>Acknowledge</button>}
        </article>
      ))}
    </div>
  )
}

function NotificationSettings({ user: savedUser, soundEnabled, onToggleSound, onEnablePush, pushStatus }) {
  const [phone, setPhone] = useState(savedUser.phone || '')
  const [smsEnabled, setSmsEnabled] = useState(savedUser.notificationPreferences?.smsEnabled === true)
  const [pushEnabled, setPushEnabled] = useState(savedUser.notificationPreferences?.pushEnabled !== false)
  const [saveMessage, setSaveMessage] = useState('')
  const [saving, setSaving] = useState(false)

  async function saveSmsPreference(event) {
    event.preventDefault()
    setSaving(true)
    setSaveMessage('')
    try {
      await api('/api/notifications/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, smsEnabled, pushEnabled }),
      })
      const user = JSON.parse(localStorage.getItem('campusmind_user') || '{}')
      localStorage.setItem('campusmind_user', JSON.stringify({
        ...user,
        phone,
        notificationPreferences: { ...user.notificationPreferences, smsEnabled, pushEnabled },
      }))
      setSaveMessage('Notification preferences saved.')
    } catch (error) {
      setSaveMessage(error.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="notification-settings">
      <h3>Notification preferences</h3>
      <div className="preference-row"><span>In-app alert sound</span><button type="button" className="compact-button" onClick={onToggleSound}>{soundEnabled ? 'Enabled' : 'Disabled'}</button></div>
      <div className="preference-row"><span>Push notifications</span><button type="button" className="compact-button" onClick={onEnablePush}>Enable on this device</button></div>
      <label className="sms-consent"><input type="checkbox" checked={pushEnabled} onChange={event => setPushEnabled(event.target.checked)} /> Allow push notifications to registered devices</label>
      <form onSubmit={saveSmsPreference}>
        <label>SMS phone number<input type="tel" inputMode="tel" autoComplete="tel" placeholder="+15551234567" value={phone} onChange={event => setPhone(event.target.value)} /></label>
        <label className="sms-consent"><input type="checkbox" checked={smsEnabled} onChange={event => setSmsEnabled(event.target.checked)} /> Send SMS fallback alerts to this number</label>
        <button type="submit" className="compact-button" disabled={saving}>{saving ? 'Saving…' : 'Save notification preferences'}</button>
      </form>
      {(pushStatus || saveMessage) && <p className="notification-feedback" role="status">{saveMessage || pushStatus}</p>}
      <p className="settings-note">SMS is sent only with your opt-in and when the SMS gateway is configured. Carrier rates may apply.</p>
    </section>
  )
}

function WorkspacePage({ activeNav, complaints, stats, user, onReport, onRefresh, onSignIn, onBack, selectedComplaintId, soundEnabled, onToggleSound, onEnablePush, pushStatus }) {
  const [status, setStatus] = useState('')
  const [statusNote, setStatusNote] = useState('')
  const [statusError, setStatusError] = useState('')
  const [statusNotice, setStatusNotice] = useState('')
  const [statusEvidence, setStatusEvidence] = useState([])
  const [answer, setAnswer] = useState('')
  const [selectedComplaint, setSelectedComplaint] = useState('')
  const [agentData, setAgentData] = useState({ agents: [], executions: [] })
  const [agentError, setAgentError] = useState('')
  const [asking, setAsking] = useState(false)
  const [staff, setStaff] = useState([])
  const [assignmentError, setAssignmentError] = useState('')
  const [queueFilter, setQueueFilter] = useState('All')

  useEffect(() => {
    if (selectedComplaintId) setSelectedComplaint(selectedComplaintId)
  }, [selectedComplaintId])

  useEffect(() => {
    if (!selectedComplaintId) return
    const targetId = activeNav === 'Departments' ? `complaint-${selectedComplaintId}` : `student-complaint-${selectedComplaintId}`
    document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [activeNav, selectedComplaintId])

  useEffect(() => {
    if (activeNav !== 'Departments' || user?.role !== 'department') return
    api('/api/department/staff')
      .then(data => setStaff(data.staff))
      .catch(error => setAssignmentError(error.message))
  }, [activeNav, user])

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
      await publishComplaintStatus(item, status, statusNote, statusEvidence)
      setStatusNote('')
      setStatus('')
      setStatusEvidence([])
      setStatusNotice('Update published. The student has been notified.')
    } catch (error) {
      setStatusError(error.message)
    }
  }

  async function publishComplaintStatus(item, nextStatus, note, evidence = []) {
    const form = new FormData()
    form.append('status', nextStatus)
    form.append('note', note)
    evidence.forEach(file => form.append('evidence', file))
    await api(`/api/complaints/${item.id}/status`, { method: 'PATCH', body: form })
    await onRefresh()
  }

  async function assignStaff(item, staffId) {
    setAssignmentError('')
    try {
      await api(`/api/complaints/${item.id}/assignee`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId }),
      })
      await onRefresh()
    } catch (error) {
      setAssignmentError(error.message)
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
  const visibleQueueComplaints = complaints.filter(item => {
    if (queueFilter === 'Overdue') return item.departmentResponseDueAt && new Date(item.departmentResponseDueAt) <= new Date() && !item.departmentAcknowledgedAt && item.status !== 'Closed'
    if (queueFilter === 'In Progress') return item.status === 'In Progress'
    if (queueFilter === 'Resolved') return ['Closed', 'Awaiting Student Confirmation'].includes(item.status)
    if (queueFilter === 'New') return item.status === 'Assigned' && !item.departmentFirstResponseAt
    if (queueFilter === 'Pending') return ['Submitted', 'Needs Department Review', 'Reopened'].includes(item.status)
    return true
  })

  return (
    <div className="workspace-page">
      <div className="workspace-heading">{activeNav !== 'Overview' && <button className="workspace-back" onClick={onBack}><ArrowLeft size={16}/>Back</button>}<div><p className="eyebrow">CAMPUS WORKSPACE</p><h1>{activeNav === 'Departments' && user?.role === 'department' ? `${user.department} Department Workspace` : titleMap[activeNav] || activeNav}</h1></div>{['My Complaints','Campus Map','Departments'].includes(activeNav) && <button className="primary-button workspace-action" onClick={onReport}><Plus size={17}/>Report problem</button>}</div>

      {activeNav === 'My Complaints' && (
        <div className="card complaints-card">
          {complaints.length === 0 ? (
            <div className="empty-state"><div><ClipboardList size={24}/></div><strong>No complaints submitted</strong><p>Your reports will appear here.</p></div>
          ) : (
            <div className="student-complaint-list">
              {complaints.map(item => {
                const update = latestComplaintUpdate(item)
                return (
                  <article className={`student-complaint ${selectedComplaintId === item.id ? 'selected-complaint' : ''}`} id={`student-complaint-${item.id}`} key={item.id}>
                    <div className="student-complaint-heading">
                      <div><h2>{item.title}</h2><span>{item.id}</span></div>
                      <span className={`status ${item.status.toLowerCase().replaceAll(' ', '-')}`}>{item.status}</span>
                    </div>
                    <div className="student-complaint-details">
                      <div><span>Reported</span><strong>{formatDateTime(item.createdAt)}</strong></div>
                      <div><span>Location</span><strong>{item.location}</strong></div>
                      <div><span>Department</span><strong>{item.department}</strong></div>
                      <div><span>Category</span><strong>{item.category}</strong></div>
                      <div><span>Priority</span><strong>{item.priority}</strong></div>
                    </div>
                    <p className="complaint-description">{item.description}</p>
                    {item.evidence?.length > 0 && <div className="evidence-gallery">{item.evidence.map(path => <a href={path} target="_blank" rel="noreferrer" key={path}>View attachment</a>)}</div>}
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
        <div className="location-grid">{campusHighlights.map(item => {
          const locationComplaints = complaints.filter(complaint => complaint.location.includes(item.title))
          const openIssues = locationComplaints.filter(complaint => !['Closed', 'Awaiting Student Confirmation'].includes(complaint.status)).length
          return <article className="location-card" key={item.title}><img src={item.image} alt={item.title}/><div><strong>{item.title}</strong><p>{item.detail}</p><section className="location-stats"><span><strong>{locationComplaints.length}</strong> reported</span><span><strong>{openIssues}</strong> open</span><span className={openIssues ? 'location-status-open' : 'location-status-clear'}>{openIssues ? 'Needs attention' : 'All clear'}</span></section></div></article>
        })}</div>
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
              <>
              <div className="queue-filters" aria-label="Filter department queue">
                {['All', 'New', 'Pending', 'In Progress', 'Resolved', 'Overdue'].map(filter => <button key={filter} className={queueFilter === filter ? 'active' : ''} onClick={() => setQueueFilter(filter)}>{filter}{filter === 'Overdue' && stats.overdue > 0 ? ` (${stats.overdue})` : ''}</button>)}
              </div>
              <div className="department-queue-list">
                {visibleQueueComplaints.length === 0 && <div className="empty-state"><div><ClipboardList size={24}/></div><strong>No complaints in this filter</strong><p>Choose another queue filter to see assigned work.</p></div>}
                {visibleQueueComplaints.map(item => {
                  const update = latestComplaintUpdate(item)
                  return (
                    <article className={`department-queue-item ${selectedComplaintId === item.id ? 'selected-complaint' : ''}`} id={`complaint-${item.id}`} key={item.id}>
                      <div className="department-queue-title"><div><strong>{item.title}</strong><span>{item.id}</span></div><span className={`status ${item.status.toLowerCase().replaceAll(' ', '-')}`}>{item.status}</span></div>
                      <div className="department-queue-details">
                        <span><strong>Reported</strong>{formatDateTime(item.createdAt)}</span>
                        <span><strong>Location</strong>{item.location}</span>
                        <span><strong>Category</strong>{item.category}</span>
                        <span><strong>Priority</strong>{item.priority}</span>
                        <span><strong>Responsible department</strong>{item.department}</span>
                        {item.departmentResponseDueAt && <span className={new Date(item.departmentResponseDueAt) < new Date() && !item.departmentAcknowledgedAt ? 'overdue-detail' : ''}><strong>Response due</strong>{formatDateTime(item.departmentResponseDueAt)}</span>}
                      </div>
                      <div className="department-queue-update"><Clock3 size={15}/><span><strong>Latest update: {update?.status || item.status}</strong><small>{update?.note || 'Add an update note when changing this complaint.'}</small><small>{formatDateTime(update?.at || item.updatedAt)}</small></span></div>
                      <DepartmentResolutionAction
                        item={item}
                        onResolve={(complaint, note, evidence) => publishComplaintStatus(complaint, 'Awaiting Student Confirmation', note, evidence)}
                      />
                      {!item.departmentAcknowledgedAt && <button className="compact-button acknowledge-complaint" onClick={async () => {
                        try {
                          await api(`/api/complaints/${item.id}/acknowledge`, { method: 'PATCH' })
                          await onRefresh()
                        } catch (error) {
                          setAssignmentError(error.message)
                        }
                      }}>Acknowledge complaint</button>}
                      <details className="complaint-more" open={selectedComplaintId === item.id}>
                        <summary>Review details and assign staff</summary>
                        <p>{item.description}</p>
                        {item.evidence?.length > 0 && <div className="evidence-gallery">{item.evidence.map(path => <a href={path} target="_blank" rel="noreferrer" key={path}>View image evidence</a>)}</div>}
                        <label>Assigned staff
                          <select value={item.assignedStaffId || ''} onChange={event => assignStaff(item, event.target.value)}>
                            <option value="">Unassigned</option>
                            {staff.map(person => <option value={person.id} key={person.id}>{person.name} ({person.role})</option>)}
                          </select>
                        </label>
                        {assignmentError && <p className="form-error">{assignmentError}</p>}
                      </details>
                    </article>
                  )
                })}
              </div>
              </>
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
          <label className="status-evidence-upload">Resolution images<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={event => setStatusEvidence(Array.from(event.target.files || []).slice(0, 5))}/></label>
          <button className="primary-button status-publish-button" disabled={!selectedComplaint || !status || !statusNote.trim()} onClick={() => updateStatus(selectedComplaintData)}>Publish update</button>
          {statusError && <p className="form-error status-feedback">{statusError}</p>}
          {statusNotice && <p className="status-success status-feedback">{statusNotice}</p>}
        </section>
      )}

      {activeNav === 'Settings' && <div className="card settings-card"><h2>Profile & preferences</h2>{user ? <><div><p><strong>Name:</strong> {user.name}</p><p><strong>Email:</strong> {user.email}</p><p><strong>Role:</strong> {user.role}</p>{user.department && <p><strong>Department:</strong> {user.department}</p>}</div><NotificationSettings user={user} soundEnabled={soundEnabled} onToggleSound={onToggleSound} onEnablePush={onEnablePush} pushStatus={pushStatus}/></> : <p>Please sign in to manage profile settings.</p>}</div>}
      {activeNav === 'Help & Support' && <div className="card settings-card"><h2>Help & Support</h2><p>Use “Report a Problem” to submit a complaint. Authentication is required to preserve ownership and authorized status updates.</p><button className="compact-button" onClick={onSignIn}>Open sign-in</button></div>}
    </div>
  )
}

function DepartmentResolutionAction({ item, onResolve }) {
  const [note, setNote] = useState('')
  const [evidence, setEvidence] = useState([])
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (item.status === 'Closed') {
    return (
      <div className="resolution-state resolution-confirmed" role="status">
        <CheckCircle2 size={18} />
        <span><strong>Resolution confirmed</strong><small>The student confirmed this complaint is resolved.</small></span>
      </div>
    )
  }

  if (item.status === 'Awaiting Student Confirmation') {
    return (
      <div className="resolution-state resolution-pending" role="status">
        <Clock3 size={18} />
        <span><strong>Resolution submitted</strong><small>Waiting for the student to confirm the issue is resolved.</small></span>
      </div>
    )
  }

  async function submitResolution(event) {
    event.preventDefault()
    if (!note.trim()) {
      setError('Describe the work completed before submitting the resolution.')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      await onResolve(item, note.trim(), evidence)
      setNote('')
      setEvidence([])
    } catch (submitError) {
      setError(submitError.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="department-resolution" onSubmit={submitResolution}>
      <div className="department-resolution-heading">
        <CheckCircle2 size={18} />
        <span><strong>Mark work as resolved</strong><small>The student will be asked to confirm the fix.</small></span>
      </div>
      <label>
        Resolution update for the student
        <textarea value={note} onChange={event => { setNote(event.target.value); setError('') }} placeholder="Describe the work completed and how the issue was addressed." rows="2" />
      </label>
      <label className="resolution-evidence">
        Add completion photos (optional)
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={event => { setEvidence(Array.from(event.target.files || []).slice(0, 5)); setError('') }} />
      </label>
      <button className="primary-button resolution-submit" type="submit" disabled={submitting || !note.trim()}>
        <CheckCircle2 size={16} />{submitting ? 'Submitting…' : 'Submit resolution'}
      </button>
      {error && <p className="form-error resolution-error" role="alert">{error}</p>}
    </form>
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
  const [category, setCategory] = useState('AI recommended')
  const [location, setLocation] = useState('Block 1')
  const [priority, setPriority] = useState('AI recommended')
  const [evidence, setEvidence] = useState([])
  const [submittedComplaintId, setSubmittedComplaintId] = useState('')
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
      form.append('category', category)
      evidence.forEach(file => form.append('evidence', file))
      const result = await api('/api/complaints', { method: 'POST', body: form })
      await onSubmitted()
      setSubmittedComplaintId(result.complaint.id)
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
        {submittedComplaintId ? (
          <div className="submission-confirmation" role="status"><CheckCircle2 size={30}/><h3>Complaint submitted</h3><p>Your tracking ID is <strong>{submittedComplaintId}</strong>. You can follow updates in My Complaints.</p><button type="button" className="primary-button" onClick={onClose}>Done</button></div>
        ) : <>
        <label>Problem description<textarea rows="4" value={description} onChange={event => setDescription(event.target.value)} placeholder="Describe what happened and where it occurred..." /></label>
        <div className="form-grid">
          <label>Category<select value={category} onChange={event => setCategory(event.target.value)}><option>AI recommended</option>{categories.map(item => <option key={item}>{item}</option>)}</select></label>
          <label>Department<select value={department} onChange={event => setDepartment(event.target.value)}><option>AI recommended</option>{departments.map(item => <option key={item.name}>{item.name}</option>)}</select></label>
          <label>Priority<select value={priority} onChange={event => setPriority(event.target.value)}><option>AI recommended</option><option>Critical</option><option>High</option><option>Medium</option><option>Low</option></select></label>
          <label>Location<select value={location} onChange={event => setLocation(event.target.value)}>{locations.map(item => <option key={item}>{item}</option>)}</select></label>
          <label>Room / Area<input type="text" placeholder="e.g. Room 204" /></label>
        </div>
        <label className="evidence-upload">Image evidence (up to 5 images)<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={event => setEvidence(Array.from(event.target.files || []).slice(0, 5))}/></label>
        {evidence.length > 0 && <p className="selected-files">{evidence.map(file => file.name).join(', ')}</p>}
        {error && <p className="form-error">{error}</p>}
        <div className="modal-actions"><button type="button" className="cancel-button" onClick={onClose}>Cancel</button><button type="submit" className="primary-button" disabled={submitting}>{submitting ? 'Submitting...' : 'Submit complaint'}</button></div>
        </>}
      </form>
    </div>
  )
}

function AuthModal({ onClose, onAuthenticated }) {
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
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
        : { name, email, password, role: 'student' }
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
          <p className="auth-description">{mode === 'login' ? 'Sign in to your existing workspace.' : 'Create a student account. Staff accounts are provisioned by an administrator.'}</p>
          {mode === 'register' && <label>Full name<input value={name} onChange={event => setName(event.target.value)} required placeholder="Enter your name" /></label>}
          <label>Email address<input type="email" value={email} onChange={event => setEmail(event.target.value)} required placeholder="name@college.edu" /></label>
          <label>Password<input type="password" value={password} onChange={event => setPassword(event.target.value)} required minLength="6" placeholder="Minimum 6 characters" /></label>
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
