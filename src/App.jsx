import { useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  Bell, Search, LayoutDashboard, ClipboardList, Plus, Building2, Bot,
  BarChart3, Users, Settings, LifeBuoy, ChevronDown, ChevronRight,
  ArrowUpRight, Clock3, CheckCircle2, CircleDot, AlertTriangle,
  MapPin, X, Menu, GraduationCap, ShieldCheck, LogOut,
  Cpu, BrainCircuit, Radio, Zap, Volume2, VolumeX, Home, Download, ArrowLeft, Eye, EyeOff,
} from 'lucide-react'
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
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
  'Electrical issues', 'Water supply', 'Internet and Wi-Fi', 'Classroom equipment',
  'Laboratory equipment', 'Cleanliness', 'Infrastructure', 'Other maintenance issues',
]

const campusHighlights = [
  { title: 'Block 1', detail: 'Academic building', image: '/campus/block-1.jpg', keywords: 'block building academic campus location' },
  { title: 'Block 2', detail: 'Classrooms & labs', image: '/campus/block-2.jpg', keywords: 'block building classroom classrooms lab labs campus location' },
  { title: 'Block 3', detail: 'Departments & labs', image: '/campus/block-3.jpg', keywords: 'block building department departments lab labs campus location' },
  { title: 'Block 4', detail: 'Lecture facilities', image: '/campus/block-4.jpg', keywords: 'block building lecture facilities campus location' },
  { title: 'Canteen', detail: 'Student dining', image: '/campus/canteen.jpg', keywords: 'canteen dining food facility campus location' },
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
  const [showAuth, setShowAuth] = useState(() => {
    const hasResetLink = new URLSearchParams(window.location.search).has('reset')
    return hasResetLink || !localStorage.getItem('campusmind_token')
  })
  const [mobileNav, setMobileNav] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [campusMenuOpen, setCampusMenuOpen] = useState(false)
  const [selectedCampus, setSelectedCampus] = useState('College Campus')
  const [selectedCampusItem, setSelectedCampusItem] = useState(null)
  const [reportLocation, setReportLocation] = useState(() => {
    const requestedLocation = new URLSearchParams(window.location.search).get('location')
    return locations.includes(requestedLocation) ? requestedLocation : locations[0]
  })
  const [reportAfterAuth, setReportAfterAuth] = useState(false)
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
  const [liveDataState, setLiveDataState] = useState(() => localStorage.getItem('campusmind_token') ? 'loading' : 'guest')
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('campusmind_user')
    return saved ? JSON.parse(saved) : null
  })
  const [tokenReady, setTokenReady] = useState(Boolean(localStorage.getItem('campusmind_token')))

  async function loadLiveData() {
    if (!localStorage.getItem('campusmind_token')) {
      setLiveDataState('guest')
      return
    }
    setLiveDataState('loading')
    try {
      const [complaintData, statsData, notificationData] = await Promise.all([
        api('/api/complaints'),
        api('/api/stats'),
        api('/api/notifications'),
      ])
      setComplaints(complaintData.complaints)
      setStats(statsData)
      setNotifications(notificationData.notifications)
      setLiveDataState('loaded')
    } catch (error) {
      if (error.status === 401) {
        localStorage.removeItem('campusmind_token')
        localStorage.removeItem('campusmind_user')
        setUser(null)
        setTokenReady(false)
        setShowAuth(true)
        setLiveDataState('guest')
      } else {
        setServerMessage(error.message)
        setLiveDataState('error')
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
    const qrLocation = new URLSearchParams(window.location.search).get('location')
    if (!qrLocation || !locations.includes(qrLocation)) return
    if (tokenReady) setShowReport(true)
    else setShowAuth(true)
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
  }, [tokenReady, soundEnabled, activeNav])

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
      } else if (event.key === 'Escape') {
        setCampusMenuOpen(false)
        setMobileNav(false)
        setSelectedCampusItem(null)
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
    setActiveNav(auth.user.role === 'department'
      ? 'Departments'
      : auth.user.role === 'faculty'
        ? 'My Complaints'
        : auth.user.role === 'admin'
          ? 'Users'
          : 'Overview')
    setTokenReady(true)
    setShowAuth(false)
    if (reportAfterAuth) {
      setShowReport(true)
      setReportAfterAuth(false)
    }
  }

  async function installApplication() {
    if (!installPrompt) return
    await installPrompt.prompt()
    await installPrompt.userChoice
    setInstallPrompt(null)
  }

  function logout() {
    api('/api/auth/logout', { method: 'POST' })
      .catch(error => setServerMessage(error.message))
    localStorage.removeItem('campusmind_token')
    localStorage.removeItem('campusmind_user')
    setUser(null)
    setTokenReady(false)
    setComplaints([])
    setStats({ total: 0, inProgress: 0, resolved: 0, rejected: 0, attention: 0 })
    setNotifications([])
    setSelectedComplaintId('')
    setToastNotification(null)
    setLiveDataState('guest')
    setShowAuth(true)
  }

  function navigateTo(page) {
    setActiveNav(page)
    setMobileNav(false)
  }

  const normalizedSearch = searchTerm.trim().toLocaleLowerCase()
  const searchResults = useMemo(() => {
    if (!normalizedSearch) return []
    const results = [
      ...campusHighlights
        .filter(item => `${item.title} ${item.detail} ${item.keywords}`.toLocaleLowerCase().includes(normalizedSearch))
        .map(item => ({ type: 'location', label: item.title, detail: item.detail, item })),
      ...departments
        .filter(item => `${item.name} department`.toLocaleLowerCase().includes(normalizedSearch))
        .map(item => ({ type: 'department', label: item.name, detail: 'Campus department' })),
      ...(user ? complaints
        .filter(item => `${item.id} ${item.title} ${item.location} ${item.area || ''} ${item.department} ${item.status} ${item.category} ${item.description}`.toLocaleLowerCase().includes(normalizedSearch))
        .map(item => ({ type: 'complaint', label: item.title, detail: `${item.id} · ${item.location}`, complaint: item })) : []),
    ]
    return results.slice(0, 8)
  }, [normalizedSearch, user, complaints])

  function chooseSearchResult(result) {
    setSearchTerm('')
    if (result.type === 'complaint') {
      setSelectedComplaintId(result.complaint.id)
      navigateTo(user?.role === 'department' ? 'Departments' : ['student', 'faculty'].includes(user?.role) ? 'My Complaints' : 'Overview')
      return
    }
    setSelectedCampusItem(result.type === 'location'
      ? { ...result.item, type: 'location' }
      : { title: result.label, detail: result.detail, type: 'department' })
  }

  function openLocationReport(location) {
    setReportLocation(location)
    setSelectedCampusItem(null)
    if (tokenReady) setShowReport(true)
    else {
      setReportAfterAuth(true)
      setShowAuth(true)
    }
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
      <aside id="primary-sidebar" className={`sidebar ${mobileNav ? 'mobile-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><GraduationCap size={21} /></div>
          <div><strong>CampusMind</strong><span>AI</span></div>
        </div>
        <button type="button" className="sidebar-close" aria-label="Close navigation" onClick={() => setMobileNav(false)}><X size={19}/></button>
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
          {user?.role === 'admin' && <button className={`nav-item ${activeNav === 'Users' ? 'active' : ''}`} onClick={() => navigateTo('Users')}><Users size={19} /><span>Manage users</span></button>}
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
          <button className="menu-button" aria-label={mobileNav ? 'Close navigation' : 'Open navigation'} aria-expanded={mobileNav} aria-controls="primary-sidebar" onClick={() => setMobileNav(!mobileNav)}><Menu size={21} /></button>
          <div className="search-control">
            <div className="search-box"><Search size={18} /><input ref={searchInputRef} type="search" role="combobox" aria-label="Search campus locations, departments, or complaints" aria-expanded={Boolean(normalizedSearch)} aria-controls="campus-search-results" value={searchTerm} onChange={event => setSearchTerm(event.target.value)} onKeyDown={event => {
              if (event.key === 'Escape') {
                setSearchTerm('')
                event.currentTarget.blur()
              } else if (event.key === 'Enter' && searchResults.length) {
                event.preventDefault()
                chooseSearchResult(searchResults[0])
              }
            }} placeholder="Search campus locations, departments..." /><kbd>Ctrl K</kbd></div>
            {normalizedSearch && <div className="campus-search-results" id="campus-search-results" role="listbox" aria-label="Search results">
              {searchResults.length ? searchResults.map((result, index) => (
                <button type="button" role="option" aria-selected="false" className="campus-search-result" key={`${result.type}-${result.label}-${index}`} onClick={() => chooseSearchResult(result)}>
                  <span>{result.label}</span><small>{result.type === 'complaint' ? result.detail : `${result.type === 'location' ? 'Location' : 'Department'} · ${result.detail}`}</small>
                </button>
              )) : <p className="campus-search-empty" role="status">No results found</p>}
            </div>}
          </div>
          <div className="top-actions">
            <button className="icon-button" aria-label={`Notifications, ${notifications.filter(item => !item.read).length} unread`} onClick={() => setShowNotifications(!showNotifications)}><Bell size={19} />{notifications.some(item => !item.read) && <i />}{notifications.filter(item => !item.read).length > 0 && <span className="notification-count">{notifications.filter(item => !item.read).length}</span>}</button>
            {installPrompt && <button className="install-button" onClick={installApplication}><Download size={15}/><span>Install</span></button>}
            <div className="campus-menu-wrap">
              <button type="button" className="campus-select" aria-haspopup="menu" aria-expanded={campusMenuOpen} onClick={() => setCampusMenuOpen(open => !open)}><span className="campus-crest">C</span><span>{selectedCampus}</span><ChevronDown size={15} /></button>
              {campusMenuOpen && <div className="campus-dropdown" role="menu" aria-label="Campus selector">
                <p>Available campus</p>
                <button type="button" role="menuitemradio" aria-checked={selectedCampus === 'College Campus'} onClick={() => { setSelectedCampus('College Campus'); setCampusMenuOpen(false) }}>
                  <span><strong>College Campus</strong><small>Current campus · 5 locations</small></span>
                  {selectedCampus === 'College Campus' && <CheckCircle2 size={16}/>}
                </button>
                <p>Campus locations</p>
                {campusHighlights.map(item => <button type="button" role="menuitem" key={item.title} onClick={() => {
                  setCampusMenuOpen(false)
                  setSelectedCampusItem({ ...item, type: 'location' })
                }}><span><strong>{item.title}</strong><small>{item.detail}</small></span></button>)}
              </div>}
            </div>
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
                aria-label={`View ${item.title}: ${item.detail}`}
                style={{ '--gallery-index': index }}
                onClick={() => setSelectedCampusItem({ ...item, type: 'location' })}
              >
                <img src={item.image} alt={item.title}/>
                <span className="campus-gallery-shade"/>
                <span className="campus-gallery-content"><span>{String(index + 1).padStart(2, '0')}</span><span><strong>{item.title}</strong><p>{item.detail}</p></span></span>
              </button>
            ))}
          </section>
          {liveDataState === 'guest' && <div className="guest-data-notice" role="status">
            <div><strong>Complaint statistics require sign in</strong><p>Sign in to view live complaint counts, department totals, and recent reports. Campus locations are available to everyone.</p></div>
            <button type="button" className="compact-button" onClick={() => setShowAuth(true)}>Sign in</button>
          </div>}
          {liveDataState === 'error' && <div className="guest-data-notice" role="alert">
            <div><strong>Complaint statistics are unavailable</strong><p>We could not load authorized campus data. Check your connection and try again.</p></div>
            <button type="button" className="compact-button" onClick={() => loadLiveData()}>Retry</button>
          </div>}
          <section className="stats-grid">
            <StatCard title="Total complaints" value={liveDataState === 'loaded' ? stats.total : '—'} icon={ClipboardList} tone="purple" />
            <StatCard title="In progress" value={liveDataState === 'loaded' ? stats.inProgress : '—'} icon={Clock3} tone="amber" />
            <StatCard title="Resolved" value={liveDataState === 'loaded' ? stats.resolved : '—'} icon={CheckCircle2} tone="green" />
            <StatCard title="Needs attention" value={liveDataState === 'loaded' ? stats.attention : '—'} icon={AlertTriangle} tone="red" />
            <StatCard title="Rejected" value={liveDataState === 'loaded' ? stats.rejected || 0 : '—'} icon={X} tone="red" />
            {['department', 'admin'].includes(user?.role) && <StatCard title="Overdue" value={liveDataState === 'loaded' ? stats.overdue || 0 : '—'} icon={Clock3} tone="red" />}
          </section>

          <section className="dashboard-grid">
            <div className="card chart-card">
              <div className="card-header">
                <div><h2>Complaint activity</h2><p>Based on recorded campus complaints</p></div>
              </div>
              <div className="legend"><span><i className="purple-dot" />New complaints</span><span><i className="teal-dot" />Resolved</span></div>
              <div className="chart">{liveDataState !== 'loaded' ? <div className="chart-empty">{liveDataState === 'guest' ? 'Sign in to view complaint activity.' : liveDataState === 'loading' ? 'Loading complaint activity…' : 'Complaint activity could not be loaded.'}</div> : stats.trend?.some(item => item.new || item.resolved) ? <ResponsiveContainer width="100%" height="100%">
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
                    <strong>{liveDataState === 'loaded' ? complaints.filter(item => item.department === name).length : '—'}</strong>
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
                <strong>{liveDataState === 'loaded' ? 'No complaints recorded' : liveDataState === 'guest' ? 'Sign in to view complaints' : liveDataState === 'loading' ? 'Loading complaints…' : 'Complaints could not be loaded'}</strong>
                <p>{liveDataState === 'loaded' ? 'New reports will appear here in real time.' : liveDataState === 'guest' ? 'Complaint records are private to authorized campus accounts.' : liveDataState === 'loading' ? 'Fetching authorized campus data.' : 'Check your connection and retry to load authorized campus data.'}</p>
                {liveDataState === 'guest' && <button type="button" className="compact-button" onClick={() => setShowAuth(true)}>Sign in</button>}
                {liveDataState === 'error' && <button type="button" className="compact-button" onClick={() => loadLiveData()}>Retry</button>}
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

      {showReport && <ReportModal
        initialLocation={reportLocation}
        initialArea={new URLSearchParams(window.location.search).get('area')}
        onClose={() => setShowReport(false)}
        onSubmitted={loadLiveData}
      />}
      {showAuth && <AuthModal required={!tokenReady} onClose={() => setShowAuth(false)} onAuthenticated={handleAuthenticated} />}
      {selectedCampusItem && <div className="location-info-backdrop" onMouseDown={event => {
        if (event.target === event.currentTarget) setSelectedCampusItem(null)
      }}>
        <section className="location-info-dialog" role="dialog" aria-modal="true" aria-labelledby="location-info-title">
          <button type="button" className="location-info-close" aria-label="Close location details" onClick={() => setSelectedCampusItem(null)}><X size={19}/></button>
          {selectedCampusItem.type === 'location' && <img src={selectedCampusItem.image} alt="" />}
          <div className="location-info-copy">
            <p className="eyebrow">{selectedCampusItem.type === 'location' ? 'CAMPUS LOCATION' : 'CAMPUS DEPARTMENT'}</p>
            <h2 id="location-info-title">{selectedCampusItem.title}</h2>
            <p>{selectedCampusItem.type === 'location' ? selectedCampusItem.detail : 'This department is available for campus complaint assignment.'}</p>
            {selectedCampusItem.type === 'location' && <button type="button" className="primary-button" onClick={() => openLocationReport(selectedCampusItem.title)}>
              <Plus size={16}/>{tokenReady ? 'Report at this location' : 'Sign in to report here'}
            </button>}
          </div>
        </section>
      </div>}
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
  const [emailEnabled, setEmailEnabled] = useState(savedUser.notificationPreferences?.emailEnabled === true)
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
        body: JSON.stringify({ phone, smsEnabled, pushEnabled, emailEnabled }),
      })
      const user = JSON.parse(localStorage.getItem('campusmind_user') || '{}')
      localStorage.setItem('campusmind_user', JSON.stringify({
        ...user,
        phone,
        notificationPreferences: { ...user.notificationPreferences, smsEnabled, pushEnabled, emailEnabled },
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
        <label className="sms-consent"><input type="checkbox" checked={emailEnabled} onChange={event => setEmailEnabled(event.target.checked)} /> Email me complaint updates</label>
        <label>SMS phone number<input type="tel" inputMode="tel" autoComplete="tel" placeholder="+15551234567" value={phone} onChange={event => setPhone(event.target.value)} /></label>
        <label className="sms-consent"><input type="checkbox" checked={smsEnabled} onChange={event => setSmsEnabled(event.target.checked)} /> Send SMS fallback alerts to this number</label>
        <button type="submit" className="compact-button" disabled={saving}>{saving ? 'Saving…' : 'Save notification preferences'}</button>
      </form>
      {(pushStatus || saveMessage) && <p className="notification-feedback" role="status">{saveMessage || pushStatus}</p>}
      <p className="settings-note">SMS is sent only with your opt-in and when the SMS gateway is configured. Carrier rates may apply.</p>
      <p className="settings-note">Email is sent only with your opt-in and when the administrator configures the Resend provider.</p>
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
  const [mapRecords, setMapRecords] = useState([])
  const [mapLoading, setMapLoading] = useState(false)
  const [mapError, setMapError] = useState('')
  const [selectedMapLocation, setSelectedMapLocation] = useState('')
  const [mapCategory, setMapCategory] = useState('All')
  const [mapStatus, setMapStatus] = useState('All')
  const [analyticsStats, setAnalyticsStats] = useState(null)
  const [analyticsLoading, setAnalyticsLoading] = useState(false)
  const [analyticsError, setAnalyticsError] = useState('')
  const [analyticsFrom, setAnalyticsFrom] = useState('')
  const [analyticsTo, setAnalyticsTo] = useState('')
  const [relationError, setRelationError] = useState('')
  const [linkingComplaintId, setLinkingComplaintId] = useState('')
  const [qrLocation, setQrLocation] = useState(locations[0])
  const [qrArea, setQrArea] = useState('')
  const [generatedQr, setGeneratedQr] = useState(null)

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

  useEffect(() => {
    if (activeNav !== 'Campus Map' || !user) return
    setMapLoading(true)
    setMapError('')
    api('/api/map')
      .then(data => setMapRecords(data.locations))
      .catch(error => setMapError(error.message))
      .finally(() => setMapLoading(false))
  }, [activeNav, user])

  useEffect(() => {
    if (activeNav !== 'Analytics' || !user) return
    const query = new URLSearchParams()
    if (analyticsFrom) query.set('from', analyticsFrom)
    if (analyticsTo) query.set('to', analyticsTo)
    setAnalyticsLoading(true)
    setAnalyticsError('')
    const queryString = query.toString()
    api(`/api/stats${queryString ? `?${queryString}` : ''}`)
      .then(setAnalyticsStats)
      .catch(error => setAnalyticsError(error.message))
      .finally(() => setAnalyticsLoading(false))
  }, [activeNav, user, analyticsFrom, analyticsTo])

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
      setStatusError(error.message)
    }
  }

  async function linkRelatedComplaint(item, relatedComplaintId) {
    setRelationError('')
    setLinkingComplaintId(relatedComplaintId)
    try {
      await api(`/api/complaints/${item.id}/related`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ relatedComplaintId }),
      })
      await onRefresh()
    } catch (error) {
      setRelationError(error.message)
    } finally {
      setLinkingComplaintId('')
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
    'Users': 'User management',
    'Help & Support': 'Help & Support',
    'Settings': 'Settings',
  }

  const selectedComplaintData = complaints.find(item => item.id === selectedComplaint)
  const mapCategoryOptions = Array.from(new Set([
    ...categories,
    ...mapRecords.flatMap(record => Object.keys(record.categories || {})),
  ]))
  const visibleQueueComplaints = complaints.filter(item => {
    if (queueFilter === 'Overdue') return item.departmentResponseDueAt && new Date(item.departmentResponseDueAt) <= new Date() && !item.departmentAcknowledgedAt && !['Closed', 'Rejected'].includes(item.status)
    if (queueFilter === 'In Progress') return item.status === 'In Progress'
    if (queueFilter === 'Resolved') return ['Closed', 'Awaiting Student Confirmation'].includes(item.status)
    if (queueFilter === 'New') return item.status === 'Assigned' && !item.departmentFirstResponseAt
    if (queueFilter === 'Pending') return ['Submitted', 'Needs Department Review', 'Awaiting Reporter Information', 'Reopened'].includes(item.status)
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
                      {item.area && <div><span>Room / area</span><strong>{item.area}</strong></div>}
                      <div><span>Department</span><strong>{item.department}</strong></div>
                      <div><span>Assigned staff</span><strong>{item.assignedStaffName || 'Not assigned'}</strong></div>
                      <div><span>Category</span><strong>{item.category}</strong></div>
                      <div><span>Priority</span><strong>{item.priority}</strong></div>
                    </div>
                    <p className="complaint-description">{item.description}</p>
                    {item.status === 'Rejected' && (
                      <div className="rejection-reason">
                        <strong>This complaint was rejected</strong>
                        <p>{update?.note || 'No rejection reason was recorded. Contact campus support for help.'}</p>
                      </div>
                    )}
                    {item.status === 'Awaiting Reporter Information' && ['student', 'faculty'].includes(user?.role) && <AdditionalInformationForm
                      onSubmit={async note => {
                        await api(`/api/complaints/${item.id}/information`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ note }),
                        })
                        await onRefresh()
                      }}
                    />}
                    <EvidenceGallery evidence={[...(item.evidence || []), ...(item.timeline || []).flatMap(entry => entry.evidence || [])]} />
                    <div className="student-latest-update">
                      <div className="student-update-icon"><Clock3 size={16}/></div>
                      <div>
                        <div className="student-update-heading"><strong>Latest update: {update?.status || item.status}</strong><time>{formatDateTime(update?.at || item.updatedAt)}</time></div>
                        <p>{update?.note || 'The department has not added an update note yet.'}</p>
                        {update?.actorName && <span>Updated by {update.actorName}</span>}
                      </div>
                    </div>
                    <section className="complaint-timeline" aria-label="Complaint activity history">
                      <h3>Activity history</h3>
                      {[...(item.timeline || [])].reverse().map((entry, index) => (
                        <article key={`${entry.at}-${index}`} className="timeline-entry">
                          <span className="timeline-dot" />
                          <div><strong>{entry.status}</strong><time>{formatDateTime(entry.at)}</time>
                            {entry.actorName && <small>{entry.actorName}</small>}
                            {entry.note && <p>{entry.note}</p>}
                            <EvidenceGallery evidence={entry.evidence || []} />
                          </div>
                        </article>
                      ))}
                    </section>
                    {item.status === 'Awaiting Student Confirmation' && user && (
                      <div className="verify-actions">
                        <span>The department marked this issue ready for confirmation.</span>
                        <button onClick={() => verifyResolution(item, true)}>Confirm resolved</button>
                        <button onClick={() => verifyResolution(item, false)}>Still an issue</button>
                      </div>
                    )}
                    {item.status === 'Closed' && ['student', 'faculty'].includes(user?.role) && (
                      <StudentFeedback item={item} onSubmitted={onRefresh} />
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </div>
      )}

      {activeNav === 'Campus Map' && (
        !user ? (
          <div className="card ai-login"><Building2 size={24}/><strong>Sign in to view campus issue locations</strong><p>Campus map summaries do not expose reporter identities or complaint descriptions.</p><button className="compact-button" onClick={onSignIn}>Sign in</button></div>
        ) : (
          <>
            <div className="map-filters">
              <label>Category<select value={mapCategory} onChange={event => setMapCategory(event.target.value)}><option>All</option>{mapCategoryOptions.map(category => <option key={category}>{category}</option>)}</select></label>
              <label>Status<select value={mapStatus} onChange={event => setMapStatus(event.target.value)}><option>All</option>{['Submitted', 'Assigned', 'Needs Department Review', 'In Progress', 'On Hold', 'Awaiting Reporter Information', 'Awaiting Student Confirmation', 'Resolved', 'Reopened', 'Escalated', 'Closed', 'Rejected'].map(status => <option key={status}>{status}</option>)}</select></label>
              <span>{mapLoading ? 'Loading live campus data…' : `${mapRecords.reduce((sum, record) => sum + record.total, 0)} reports across campus`}</span>
            </div>
            {mapError && <p className="form-error">{mapError}</p>}
            <div className="location-grid">{campusHighlights.map(item => {
              const record = mapRecords.find(location => location.location === item.title)
              const categoryCount = mapCategory === 'All' ? record?.total || 0 : record?.categories?.[mapCategory] || 0
              const statusCount = mapStatus === 'All' ? categoryCount : record?.statuses?.[mapStatus] || 0
              const visibleCount = mapCategory !== 'All' && mapStatus !== 'All'
                ? record?.categoryStatuses?.[`${mapCategory}|${mapStatus}`] || 0
                : mapStatus === 'All'
                  ? categoryCount
                  : statusCount
              const isSelected = selectedMapLocation === item.title
              const activeIssues = record?.active || 0
              return <button type="button" className={`location-card ${isSelected ? 'location-card-selected' : ''}`} key={item.title} onClick={() => setSelectedMapLocation(isSelected ? '' : item.title)} aria-expanded={isSelected}>
                <img src={item.image} alt=""/>
                <div><strong>{item.title}</strong><p>{item.detail}</p><section className="location-stats"><span><strong>{visibleCount}</strong> matching reports</span><span><strong>{activeIssues}</strong> active</span><span className={activeIssues ? 'location-status-open' : 'location-status-clear'}>{activeIssues ? 'Needs attention' : 'All clear'}</span></section></div>
              </button>
            })}</div>
            {selectedMapLocation && <section className="card map-location-details">
              <div><h2>{selectedMapLocation}</h2><p>Aggregated complaint activity only; student details are private.</p></div>
              <ul>{Object.entries(mapRecords.find(location => location.location === selectedMapLocation)?.statuses || {}).map(([status, count]) => (
                <li key={status}><span className={`status ${status.toLowerCase().replaceAll(' ', '-')}`}>{status}</span><strong>{count}</strong></li>
              ))}</ul>
              {['admin', 'department'].includes(user.role) && <button className="compact-button" onClick={() => navigateTo(user.role === 'department' ? 'Departments' : 'Overview')}>Open authorized complaint workspace</button>}
              <div className="map-report-list">
                <h3>Complaint records visible to your role</h3>
                {complaints.filter(complaint =>
                  complaint.location === selectedMapLocation
                  && (mapCategory === 'All' || complaint.category === mapCategory)
                  && (mapStatus === 'All' || complaint.status === mapStatus)
                ).map(complaint => <button key={complaint.id} onClick={() => {
                  setSelectedComplaintId(complaint.id)
                  navigateTo(user.role === 'department' ? 'Departments' : ['student', 'faculty'].includes(user.role) ? 'My Complaints' : 'Overview')
                }}>
                  <span><strong>{complaint.id}</strong> · {complaint.title}</span>
                  <span className={`status ${complaint.status.toLowerCase().replaceAll(' ', '-')}`}>{complaint.status}</span>
                </button>)}
                {!complaints.some(complaint => complaint.location === selectedMapLocation && (mapCategory === 'All' || complaint.category === mapCategory) && (mapStatus === 'All' || complaint.status === mapStatus)) && <p>No matching complaint details are visible to your account.</p>}
              </div>
            </section>}
            {user.role === 'admin' && <section className="card qr-panel">
              <div className="card-header"><div><h2>Campus reporting QR codes</h2><p>Print a code for each configured building or facility. Scanning opens a location-prefilled report and still requires sign-in.</p></div><button className="compact-button" onClick={() => window.print()}>Print QR codes</button></div>
              <div className="qr-grid">{campusHighlights.map(item => {
                const url = new URL(window.location.origin)
                url.searchParams.set('location', item.title)
                return <article className="qr-card" key={item.title}><QRCodeSVG value={url.toString()} size={124} level="M" includeMargin/><strong>{item.title}</strong><span>Scan to report at {item.title}</span></article>
              })}</div>
              <form className="qr-generator" onSubmit={event => {
                event.preventDefault()
                const url = new URL(window.location.origin)
                url.searchParams.set('location', qrLocation)
                if (qrArea.trim()) url.searchParams.set('area', qrArea.trim())
                setGeneratedQr({ location: qrLocation, area: qrArea.trim(), value: url.toString() })
              }}>
                <label>Building / facility<select value={qrLocation} onChange={event => setQrLocation(event.target.value)}>{locations.map(location => <option key={location}>{location}</option>)}</select></label>
                <label>Classroom, laboratory, or area<input value={qrArea} maxLength={120} onChange={event => setQrArea(event.target.value)} placeholder="e.g. Room 204, Chemistry Lab" /></label>
                <button className="compact-button" type="submit">Generate location QR</button>
              </form>
              {generatedQr && <article className="qr-card qr-generated"><QRCodeSVG value={generatedQr.value} size={124} level="M" includeMargin/><strong>{generatedQr.location}{generatedQr.area ? ` · ${generatedQr.area}` : ''}</strong><span>Scan to prefill this campus location</span></article>}
            </section>}
          </>
        )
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
                        {item.area && <span><strong>Room / area</strong>{item.area}</span>}
                        <span><strong>Category</strong>{item.category}</span>
                        <span><strong>Priority</strong>{item.priority}</span>
                        <span><strong>Responsible department</strong>{item.department}</span>
                        <span><strong>Assigned staff</strong>{item.assignedStaffName || 'Not assigned'}</span>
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
                        <EvidenceGallery evidence={[...(item.evidence || []), ...(item.timeline || []).flatMap(entry => entry.evidence || [])]} />
                        {item.agentResults?.analysis && <section className="ai-review-panel">
                          <h3>AI analysis for staff review</h3>
                          <p>{item.agentResults.analysis.summary}</p>
                          <span>Category: {item.agentResults.analysis.category} · Priority: {item.agentResults.analysis.recommendedPriority} · Suggested department: {item.agentResults.analysis.recommendedDepartment || 'Needs review'}</span>
                          {item.agentResults.analysis.extractedDetails?.length > 0 && <ul>{item.agentResults.analysis.extractedDetails.map(detail => <li key={detail}>{detail}</li>)}</ul>}
                          {item.agentResults.analysis.safetySignals?.length > 0 && <p className="ai-safety-note">Safety indicators: {item.agentResults.analysis.safetySignals.join(', ')}</p>}
                          {item.agentResults.action?.suggestedSteps?.length > 0 && <ol>{item.agentResults.action.suggestedSteps.map(step => <li key={step}>{step}</li>)}</ol>}
                          <small>Recommendations are advisory; department staff must verify before acting.</small>
                        </section>}
                        {item.agentResults?.verification?.possibleDuplicates?.length > 0 && <section className="related-complaints">
                          <h3>Potentially related complaints</h3>
                          {item.agentResults.verification.possibleDuplicates.map(match => (
                            <div className="related-complaint" key={match.complaintId}>
                              <span><strong>{match.complaintId}</strong> · {match.title}<small>{match.location} · {match.status} · {Math.round(match.similarity * 100)}% match</small></span>
                              {match.department === item.department && <button className="compact-button" disabled={linkingComplaintId === match.complaintId || item.relatedComplaintIds?.includes(match.complaintId)} onClick={() => linkRelatedComplaint(item, match.complaintId)}>{item.relatedComplaintIds?.includes(match.complaintId) ? 'Linked' : linkingComplaintId === match.complaintId ? 'Linking…' : 'Link issue'}</button>}
                            </div>
                          ))}
                          {relationError && <p className="form-error">{relationError}</p>}
                        </section>}
                        {item.relatedComplaintIds?.length > 0 && <p className="linked-report-ids">Linked reports: {item.relatedComplaintIds.join(', ')}</p>}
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
          <div className="department-grid">{departments.map(department => { const assigned = complaints.filter(item => item.department === department.name); const DepartmentIcon = department.icon; return <article className="card department-card" key={department.name}><div className="department-card-head"><span className="department-logo" style={{ '--department-color': department.color }}><DepartmentIcon size={19} strokeWidth={1.9} /></span><strong>{department.name}</strong></div><div className="department-metrics"><div><strong>{assigned.length}</strong><span>Total</span></div><div><strong>{assigned.filter(item => !['Closed', 'Rejected'].includes(item.status)).length}</strong><span>Open</span></div></div>{user?.role === 'admin' ? <button className="compact-button" onClick={onRefresh}>Refresh workload</button> : null}</article>})}</div>
        )
      )}

      {activeNav === 'Analytics' && (
        !user ? (
          <div className="card ai-login"><BarChart3 size={24}/><strong>Sign in to view complaint analytics</strong><p>Dashboard statistics are calculated from authorized MongoDB complaint records.</p><button className="compact-button" onClick={onSignIn}>Sign in</button></div>
        ) : (
          <section className="analytics-workspace">
            <form className="analytics-date-filter" onSubmit={event => event.preventDefault()}>
              <label>From<input type="date" value={analyticsFrom} max={analyticsTo || undefined} onChange={event => setAnalyticsFrom(event.target.value)} /></label>
              <label>To<input type="date" value={analyticsTo} min={analyticsFrom || undefined} onChange={event => setAnalyticsTo(event.target.value)} /></label>
              <span>{analyticsLoading ? 'Loading live statistics…' : 'Statistics from campus complaint records'}</span>
            </form>
            {analyticsError && <p className="form-error">{analyticsError}</p>}
            {analyticsStats && <>
              <div className="analytics-stat-grid">
                <StatCard title="Total complaints" value={analyticsStats.total} icon={ClipboardList} tone="purple"/>
                <StatCard title="Pending / in progress" value={analyticsStats.inProgress} icon={Clock3} tone="amber"/>
                <StatCard title="Pending review" value={analyticsStats.pending} icon={AlertTriangle} tone="amber"/>
                <StatCard title="Resolution submitted" value={analyticsStats.resolutionSubmitted} icon={CheckCircle2} tone="purple"/>
                <StatCard title="Resolved and closed" value={analyticsStats.resolved} icon={CheckCircle2} tone="green"/>
                <StatCard title="Rejected" value={analyticsStats.rejected} icon={X} tone="red"/>
                <StatCard title="Reopened" value={analyticsStats.reopened} icon={AlertTriangle} tone="red"/>
                <StatCard title="High priority open" value={analyticsStats.highPriority} icon={Zap} tone="red"/>
                <StatCard title="Avg. resolution (hours)" value={analyticsStats.averageResolutionHours} icon={Clock3} tone="green"/>
              </div>
              <div className="analytics-grid">
                <div className="card analytics-card analytics-chart-card"><h2>Monthly complaint trend</h2>
                  {analyticsStats.monthlyTrend?.length ? <ResponsiveContainer width="100%" height={260}><BarChart data={analyticsStats.monthlyTrend} margin={{ top: 8, right: 12, left: -18, bottom: 4 }}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="month" tick={{ fontSize: 12 }}/><YAxis allowDecimals={false} tick={{ fontSize: 12 }}/><Tooltip/><Bar dataKey="complaints" name="Complaints" fill="#3568d4" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer> : <div className="chart-empty">No complaints in this date range.</div>}
                </div>
                <div className="card analytics-card analytics-chart-card"><h2>Department workload</h2>
                  {analyticsStats.departmentStats?.length ? <ResponsiveContainer width="100%" height={260}><BarChart data={analyticsStats.departmentStats} layout="vertical" margin={{ top: 8, right: 12, left: 18, bottom: 4 }}><CartesianGrid strokeDasharray="3 3" horizontal={false}/><XAxis type="number" allowDecimals={false}/><YAxis type="category" dataKey="_id" width={110} tick={{ fontSize: 11 }}/><Tooltip/><Bar dataKey="total" name="Total" fill="#20a89a" radius={[0,5,5,0]}/></BarChart></ResponsiveContainer> : <div className="chart-empty">No department data for this date range.</div>}
                </div>
              </div>
              <div className="analytics-grid analytics-lower-grid">
                <div className="card analytics-card"><h2>Department performance</h2>
                  {analyticsStats.departmentStats?.length ? <div className="table-wrap"><table><thead><tr><th>Department</th><th>Total</th><th>Open</th><th>Reopened</th></tr></thead><tbody>{analyticsStats.departmentStats.map(item=><tr key={item._id}><td>{item._id}</td><td>{item.total}</td><td>{item.open}</td><td>{item.reopened}</td></tr>)}</tbody></table></div> : <p className="analytics-empty">No department activity recorded.</p>}
                </div>
                <div className="card analytics-card"><h2>Frequently reported locations</h2>
                  {analyticsStats.frequentLocations?.length ? analyticsStats.frequentLocations.map(item=><div className="bar-row" key={item._id}><span>{item._id}</span><div><i style={{width:`${Math.max(4, item.count / analyticsStats.frequentLocations[0].count * 100)}%`,background:'#3568d4'}}/></div><strong>{item.count}</strong></div>) : <p className="analytics-empty">No location data recorded.</p>}
                </div>
              </div>
            </>}
          </section>
        )
      )}

      {(user?.role === 'department' || user?.role === 'admin') && ['Departments','Overview'].includes(activeNav) && complaints.length > 0 && (
        <section className="card status-manager">
          <div className="status-manager-heading"><h2>Post a student update</h2><p>Choose an assigned report, set its status, and explain what changed. The reporter receives a notification.</p></div>
          {selectedComplaintData && <p className="status-manager-selected"><strong>{selectedComplaintData.title}</strong><span>{selectedComplaintData.id} · Reported {formatDateTime(selectedComplaintData.createdAt)}</span></p>}
          {user.role === 'admin' && selectedComplaintData?.agentResults?.analysis && <section className="ai-review-panel status-admin-review">
            <h3>AI analysis and resolution suggestions</h3>
            <p>{selectedComplaintData.agentResults.analysis.summary}</p>
            <span>{selectedComplaintData.category} · {selectedComplaintData.priority} priority · {selectedComplaintData.department}</span>
            <ol>{(selectedComplaintData.agentResults.action?.suggestedSteps || []).map(step => <li key={step}>{step}</li>)}</ol>
            <small>Recommendations are advisory; verify them before taking action.</small>
          </section>}
          {user.role === 'admin' && selectedComplaintData?.agentResults?.verification?.possibleDuplicates?.length > 0 && <section className="related-complaints status-admin-review">
            <h3>Potentially related complaints</h3>
            {selectedComplaintData.agentResults.verification.possibleDuplicates.map(match => (
              <div className="related-complaint" key={match.complaintId}>
                <span><strong>{match.complaintId}</strong> · {match.title}<small>{match.location} · {match.status} · {Math.round(match.similarity * 100)}% match</small></span>
                <button className="compact-button" disabled={linkingComplaintId === match.complaintId || selectedComplaintData.relatedComplaintIds?.includes(match.complaintId)} onClick={() => linkRelatedComplaint(selectedComplaintData, match.complaintId)}>{selectedComplaintData.relatedComplaintIds?.includes(match.complaintId) ? 'Linked' : linkingComplaintId === match.complaintId ? 'Linking…' : 'Link common issue'}</button>
              </div>
            ))}
            {relationError && <p className="form-error">{relationError}</p>}
          </section>}
          <label>Complaint
            <select value={selectedComplaint} onChange={event => { setSelectedComplaint(event.target.value); setStatus(''); setStatusNote(''); setStatusError(''); setStatusNotice('') }}>
              <option value="">Select an assigned complaint</option>
              {complaints.map(item => <option value={item.id} key={item.id}>{item.id} — {item.title}</option>)}
            </select>
          </label>
          <label>New status
            <select value={status} onChange={event => { setStatus(event.target.value); setStatusError(''); setStatusNotice('') }}>
              <option value="">Choose status</option>
              <option>Assigned</option><option>In Progress</option><option>Awaiting Reporter Information</option><option>Awaiting Student Confirmation</option><option>Reopened</option><option>Needs Department Review</option>
              {user.role === 'admin' && <option>Rejected</option>}
            </select>
          </label>
          <label className="status-manager-note">{status === 'Rejected' ? 'Reason for rejection' : 'Update for the student'}
            <textarea value={statusNote} onChange={event => { setStatusNote(event.target.value); setStatusError(''); setStatusNotice('') }} placeholder={status === 'Rejected' ? 'Explain why this report cannot be accepted and what the student can do next.' : 'Explain what has been checked, what is being done, or what happens next.'} rows="3" />
          </label>
          <ImageEvidencePicker label="Resolution images (optional)" evidence={statusEvidence} onChange={setStatusEvidence}/>
          <button className="primary-button status-publish-button" disabled={!selectedComplaint || !status || !statusNote.trim()} onClick={() => updateStatus(selectedComplaintData)}>Publish update</button>
          {user.role === 'admin' && selectedComplaintData?.status === 'Awaiting Student Confirmation' && <div className="admin-verification-actions">
            <span>Department resolution is awaiting verification.</span>
            <button type="button" className="compact-button" onClick={() => verifyResolution(selectedComplaintData, true)}>Verify and close</button>
            <button type="button" className="compact-button" onClick={() => verifyResolution(selectedComplaintData, false)}>Reopen issue</button>
          </div>}
          {statusError && <p className="form-error status-feedback">{statusError}</p>}
          {statusNotice && <p className="status-success status-feedback">{statusNotice}</p>}
        </section>
      )}

      {activeNav === 'Settings' && <div className="card settings-card"><h2>Profile & preferences</h2>{user ? <><div><p><strong>Name:</strong> {user.name}</p><p><strong>Email:</strong> {user.email}</p><p><strong>Role:</strong> {user.role}</p>{user.department && <p><strong>Department:</strong> {user.department}</p>}</div><NotificationSettings user={user} soundEnabled={soundEnabled} onToggleSound={onToggleSound} onEnablePush={onEnablePush} pushStatus={pushStatus}/></> : <p>Please sign in to manage profile settings.</p>}</div>}
      {activeNav === 'Users' && user?.role === 'admin' && <AdminUserManagement user={user} />}
      {activeNav === 'Help & Support' && <div className="card settings-card"><h2>Help & Support</h2><p>Use “Report a Problem” to submit a complaint. Authentication is required to preserve ownership and authorized status updates.</p><button className="compact-button" onClick={onSignIn}>Open sign-in</button></div>}
    </div>
  )
}

function AdminUserManagement({ user: currentUser }) {
  const [users, setUsers] = useState([])
  const [summary, setSummary] = useState(null)
  const [edits, setEdits] = useState({})
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'department', staffId: '', rollNumber: '', department: departments[0].name })
  const [inviteForm, setInviteForm] = useState({ name: '', email: '', staffId: '', department: departments[0].name, accessKey: '' })
  const [facultyInvite, setFacultyInvite] = useState(null)
  const [pendingInvites, setPendingInvites] = useState([])
  const [accessKeys, setAccessKeys] = useState([])
  const [newFacultyKeyDepartment, setNewFacultyKeyDepartment] = useState(departments[0].name)
  const [generatedAccessKey, setGeneratedAccessKey] = useState(null)
  const [userSearch, setUserSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [issuingInvite, setIssuingInvite] = useState(false)
  const [savingUserId, setSavingUserId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function reloadUsers() {
    const [data, dashboard, inviteData, accessKeyData] = await Promise.all([
      api('/api/admin/users'),
      api('/api/admin/summary'),
      api('/api/admin/faculty-invites'),
      api('/api/admin/access-keys'),
    ])
    setUsers(data.users)
    setSummary(dashboard)
    setPendingInvites(inviteData.invites)
    setAccessKeys(accessKeyData.keys)
    setEdits(Object.fromEntries(data.users.map(user => [user.id, {
      name: user.name,
      role: user.role,
      staffId: user.staffId || '',
      rollNumber: user.rollNumber || '',
      department: user.department || '',
      isActive: user.isActive !== false,
    }])))
    setLoading(false)
  }

  useEffect(() => {
    reloadUsers().catch(loadError => {
      setError(loadError.message)
      setLoading(false)
    })
  }, [])

  function updateUserEdit(userId, key, value) {
    setEdits(current => ({
      ...current,
      [userId]: {
        ...current[userId],
        [key]: value,
        ...(key === 'role' && !['department', 'faculty', 'student'].includes(value) ? { department: '' } : {}),
      },
    }))
  }

  async function createUser(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await api('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          email: form.email,
          password: form.password,
          role: form.role,
          staffId: ['department', 'faculty'].includes(form.role) ? form.staffId : '',
          rollNumber: form.role === 'student' ? form.rollNumber : '',
          department: ['department', 'faculty', 'student'].includes(form.role) ? form.department : '',
        }),
      })
      setForm({ name: '', email: '', password: '', role: 'department', staffId: '', rollNumber: '', department: departments[0].name })
      await reloadUsers()
      setNotice('Account created. Share the temporary password with the user securely.')
    } catch (createError) {
      setError(createError.message)
    } finally {
      setSaving(false)
    }
  }

  async function issueFacultyInvite(event) {
    event.preventDefault()
    setIssuingInvite(true)
    setError('')
    setNotice('')
    setFacultyInvite(null)
    try {
      const data = await api('/api/admin/faculty-invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inviteForm),
      })
      setFacultyInvite(data.invite)
      setInviteForm({ name: '', email: '', staffId: '', department: departments[0].name, accessKey: '' })
      await reloadUsers()
      setNotice('Faculty access key created. Share it with the faculty member privately; it is displayed only once.')
    } catch (inviteError) {
      setError(inviteError.message)
    } finally {
      setIssuingInvite(false)
    }
  }

  async function revokeFacultyInvite(inviteId) {
    setError('')
    setNotice('')
    try {
      await api(`/api/admin/faculty-invites/${inviteId}`, { method: 'DELETE' })
      await reloadUsers()
      setNotice('Faculty access key revoked.')
    } catch (revokeError) {
      setError(revokeError.message)
    }
  }

  async function createFacultyAccessKey(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setGeneratedAccessKey(null)
    try {
      const data = await api('/api/admin/access-keys/faculty', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ department: newFacultyKeyDepartment }),
      })
      setGeneratedAccessKey(data.key)
      await reloadUsers()
      setNotice('One-time faculty access key generated. Copy it now; the key is not stored in plaintext.')
    } catch (keyError) {
      setError(keyError.message)
    }
  }

  async function rotateAccessKey(key) {
    setError('')
    setNotice('')
    setGeneratedAccessKey(null)
    try {
      const data = await api(`/api/admin/access-keys/${encodeURIComponent(key.id)}/rotate`, { method: 'POST' })
      setGeneratedAccessKey(data.key)
      await reloadUsers()
      setNotice('Access key rotated. Copy the new key now; the previous key no longer works.')
    } catch (keyError) {
      setError(keyError.message)
    }
  }

  async function setAccessKeyActive(key, active) {
    setError('')
    setNotice('')
    try {
      await api(`/api/admin/access-keys/${encodeURIComponent(key.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active }),
      })
      await reloadUsers()
      setNotice(`Access key ${active ? 'activated' : 'disabled'}.`)
    } catch (keyError) {
      setError(keyError.message)
    }
  }

  async function saveUser(user) {
    const edit = edits[user.id]
    if (!edit) return
    setSavingUserId(user.id)
    setError('')
    setNotice('')
    try {
      await api(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(edit),
      })
      await reloadUsers()
      setNotice(`Saved changes for ${edit.name}.`)
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setSavingUserId('')
    }
  }

  const normalizedUserSearch = userSearch.trim().toLocaleLowerCase()
  const filteredUsers = users.filter(user => {
    const edit = edits[user.id]
    return `${edit?.name || user.name} ${user.email} ${edit?.role || user.role} ${edit?.staffId || user.staffId || ''} ${edit?.rollNumber || user.rollNumber || ''} ${edit?.department || user.department || ''}`
      .toLocaleLowerCase()
      .includes(normalizedUserSearch)
  })

  return (
    <section className="admin-user-management">
      <div className="admin-dashboard-intro">
        <div><p className="eyebrow">ADMIN DASHBOARD</p><h2>Academic departments & accounts</h2><p>Manage HOD and Faculty access across all five departments.</p></div>
      </div>
      <section className="stats-grid admin-summary-grid" aria-label="Campus account totals">
        <StatCard title="Total students" value={summary?.totalStudents ?? '—'} icon={GraduationCap} tone="purple" />
        <StatCard title="Total faculty" value={summary?.totalFaculty ?? '—'} icon={Users} tone="green" />
        <StatCard title="Total HODs" value={summary?.totalHods ?? '—'} icon={ShieldCheck} tone="amber" />
        <StatCard title="Departments" value={summary?.totalDepartments ?? departments.length} icon={Building2} tone="red" />
      </section>
      <div className="card admin-department-management">
        <div className="card-header"><div><h2>Department Management</h2><p>Department accounts and faculty assignments</p></div></div>
        <div className="admin-department-grid">
          {(summary?.departments || departments.map(item => ({ name: item.name, hods: 0, faculty: 0 }))).map(item => {
            const department = departments.find(entry => entry.name === item.name)
            const DepartmentIcon = department?.icon || Building2
            return <article className="admin-department-card" key={item.name}>
              <span className="department-logo" style={{ '--department-color': department?.color || '#7669dc' }}><DepartmentIcon size={18}/></span>
              <strong>{item.name}</strong>
              <div><span>HODs</span><b>{item.hods}</b></div>
              <div><span>Faculty</span><b>{item.faculty}</b></div>
            </article>
          })}
        </div>
      </div>
      <div className="card admin-user-create">
        <div className="card-header"><div><h2>Create a campus account</h2><p>Provision HOD and Faculty accounts with a department assignment.</p></div></div>
        <form onSubmit={createUser}>
          <label>Full name<input value={form.name} maxLength="100" required onChange={event => setForm(current => ({ ...current, name: event.target.value }))} /></label>
          <label>Email<input type="email" autoComplete="email" value={form.email} maxLength="254" required onChange={event => setForm(current => ({ ...current, email: event.target.value }))} /></label>
          <label>Temporary password<input type="password" autoComplete="new-password" value={form.password} minLength="8" maxLength="72" required onChange={event => setForm(current => ({ ...current, password: event.target.value }))} /><small>Use uppercase, lowercase, a number, and a symbol.</small></label>
          <label>Account role<select value={form.role} onChange={event => setForm(current => ({ ...current, role: event.target.value }))}>
            <option value="department">HOD / Department</option><option value="faculty">Faculty</option><option value="student">Student</option><option value="admin">Administrator</option>
          </select></label>
          {['department', 'faculty'].includes(form.role) && <label>{form.role === 'faculty' ? 'Faculty ID / Employee ID' : 'HOD / Department ID'}<input value={form.staffId} maxLength="50" required onChange={event => setForm(current => ({ ...current, staffId: event.target.value }))} /></label>}
          {form.role === 'student' && <label>Roll Number<input value={form.rollNumber} maxLength="50" required onChange={event => setForm(current => ({ ...current, rollNumber: event.target.value }))} /></label>}
          {['department', 'faculty', 'student'].includes(form.role) && <label>Department<select value={form.department} onChange={event => setForm(current => ({ ...current, department: event.target.value }))}>
            {departments.map(item => <option value={item.name} key={item.name}>{item.name}</option>)}
          </select></label>}
          <button type="submit" className="primary-button" disabled={saving}>{saving ? 'Creating…' : 'Create account'}</button>
        </form>
      </div>
      <div className="card admin-user-create">
        <div className="card-header"><div><h2>Registration access keys</h2><p>Only key hashes are stored. Newly generated keys are shown once.</p></div></div>
        <form onSubmit={createFacultyAccessKey}>
          <label>Authorize a new faculty account for<select value={newFacultyKeyDepartment} onChange={event => setNewFacultyKeyDepartment(event.target.value)}>
            {departments.map(item => <option value={item.name} key={item.name}>{item.name}</option>)}
          </select></label>
          <button type="submit" className="primary-button">Generate one-time faculty key</button>
        </form>
        {generatedAccessKey && <div className="admin-invite-result" role="status">
          <p>Copy this {generatedAccessKey.role} key now. The plaintext will not be available again.</p>
          <input aria-label="New registration access key" readOnly value={generatedAccessKey.accessKey} onFocus={event => event.currentTarget.select()} />
          <button type="button" className="compact-button" onClick={() => setGeneratedAccessKey(null)}>Dismiss key</button>
        </div>}
        {accessKeys.length > 0 && <div className="admin-invite-list">
          <h3>Configured registration keys</h3>
          {accessKeys.map(key => <div className="admin-invite-row" key={key.id}>
            <div><strong>{key.role === 'admin' ? 'Administrator setup' : key.role === 'department' ? `${key.department} department` : `${key.department} faculty`}</strong><small>{key.id} · {key.used ? 'Used' : key.active ? 'Active' : 'Disabled'} · hash-only storage</small></div>
            <div className="admin-user-actions">
              <button type="button" className="compact-button" onClick={() => rotateAccessKey(key)}>Reset key</button>
              <button type="button" className="compact-button" onClick={() => setAccessKeyActive(key, !key.active)}>{key.active ? 'Disable' : 'Activate'}</button>
            </div>
          </div>)}
        </div>}
      </div>
      <div className="card admin-user-create">
        <div className="card-header"><div><h2>Issue a faculty registration key</h2><p>Create a one-time key bound to a faculty member’s email, ID, and department.</p></div></div>
        <form onSubmit={issueFacultyInvite}>
          <label>Faculty name<input value={inviteForm.name} maxLength="100" required onChange={event => setInviteForm(current => ({ ...current, name: event.target.value }))} /></label>
          <label>Email<input type="email" autoComplete="email" value={inviteForm.email} maxLength="254" required onChange={event => setInviteForm(current => ({ ...current, email: event.target.value }))} /></label>
          <label>Employee ID<input value={inviteForm.staffId} maxLength="50" required onChange={event => setInviteForm(current => ({ ...current, staffId: event.target.value }))} /></label>
          <label>Department<select value={inviteForm.department} onChange={event => setInviteForm(current => ({ ...current, department: event.target.value }))}>
            {departments.map(item => <option value={item.name} key={item.name}>{item.name}</option>)}
          </select></label>
          <label>Predefined faculty key (optional)<input value={inviteForm.accessKey} maxLength="256" autoComplete="off" placeholder="Leave blank to generate an individual key" onChange={event => setInviteForm(current => ({ ...current, accessKey: event.target.value }))} /></label>
          <button type="submit" className="primary-button" disabled={issuingInvite}>{issuingInvite ? 'Generating…' : 'Generate one-time key'}</button>
        </form>
        {facultyInvite && <div className="admin-invite-result" role="status">
          <p>Copy this key now. It cannot be retrieved later and expires {new Date(facultyInvite.expiresAt).toLocaleString()}.</p>
          <input aria-label="One-time faculty access key" readOnly value={facultyInvite.accessKey} onFocus={event => event.currentTarget.select()} />
          <button type="button" className="compact-button" onClick={() => setFacultyInvite(null)}>Dismiss key</button>
        </div>}
        {pendingInvites.length > 0 && <div className="admin-invite-list">
          <h3>Pending faculty keys</h3>
          {pendingInvites.map(invite => <div className="admin-invite-row" key={invite.id}>
            <div><strong>{invite.name}</strong><small>{invite.email} · {invite.staffId} · {invite.department}</small></div>
            <button type="button" className="compact-button" onClick={() => revokeFacultyInvite(invite.id)}>Revoke key</button>
          </div>)}
        </div>}
      </div>
      <div className="card admin-user-list">
        <div className="card-header"><div><h2>Campus users</h2><p>{users.length} account(s), with passwords and device tokens kept private.</p></div><button className="link-button" type="button" onClick={() => reloadUsers().catch(loadError => setError(loadError.message))}>Refresh</button></div>
        <label className="admin-user-search">Search accounts<input type="search" value={userSearch} onChange={event => setUserSearch(event.target.value)} placeholder="Name, email, ID, role, or department" /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p className="status-success" role="status">{notice}</p>}
        {loading ? <p className="admin-user-message">Loading accounts…</p> : users.length === 0 ? <p className="admin-user-message">No campus accounts found.</p> : filteredUsers.length === 0 ? <p className="admin-user-message">No accounts match your search.</p> : (
          <div className="table-wrap">
            <table className="admin-user-table">
              <thead><tr><th>User</th><th>Role</th><th>Account ID</th><th>Department</th><th>Account</th><th>Action</th></tr></thead>
              <tbody>{filteredUsers.map(user => {
                const edit = edits[user.id]
                const isSelf = user.id === currentUser?.id
                return <tr key={user.id}>
                  <td><input aria-label={`Name for ${user.email}`} value={edit?.name || ''} maxLength="100" onChange={event => updateUserEdit(user.id, 'name', event.target.value)} /><small>{user.email}</small></td>
                  <td><select aria-label={`Role for ${user.name}`} value={edit?.role || user.role} onChange={event => updateUserEdit(user.id, 'role', event.target.value)}>
                    <option value="student">Student</option><option value="faculty">Faculty</option><option value="department">HOD / Department</option><option value="admin">Admin</option>
                  </select></td>
                  <td>{edit?.role === 'student'
                    ? <input aria-label={`Roll number for ${user.name}`} value={edit.rollNumber} maxLength="50" onChange={event => updateUserEdit(user.id, 'rollNumber', event.target.value)} />
                    : ['department', 'faculty'].includes(edit?.role)
                      ? <input aria-label={`${edit.role === 'faculty' ? 'Faculty / Employee ID' : 'HOD / Department ID'} for ${user.name}`} value={edit.staffId} maxLength="50" onChange={event => updateUserEdit(user.id, 'staffId', event.target.value)} />
                      : '—'}</td>
                  <td>{['department', 'faculty', 'student'].includes(edit?.role) ? <select aria-label={`Department for ${user.name}`} value={edit.department} onChange={event => updateUserEdit(user.id, 'department', event.target.value)}>
                    <option value="">Select department</option>{departments.map(item => <option value={item.name} key={item.name}>{item.name}</option>)}
                  </select> : '—'}</td>
                  <td><select aria-label={`Account status for ${user.name}`} value={edit?.isActive ? 'active' : 'disabled'} disabled={isSelf} onChange={event => updateUserEdit(user.id, 'isActive', event.target.value === 'active')}>
                    <option value="active">Active</option><option value="disabled">Disabled</option>
                  </select></td>
                  <td><button className="compact-button" type="button" disabled={savingUserId === user.id} onClick={() => saveUser(user)}>{savingUserId === user.id ? 'Saving…' : 'Save'}</button></td>
                </tr>
              })}</tbody>
            </table>
          </div>
        )}
        <p className="settings-note">Disabling an account preserves its complaints and immediately blocks future API access and live event connections.</p>
      </div>
    </section>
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
      <ImageEvidencePicker className="resolution-evidence" label="Add completion photos (optional)" evidence={evidence} onChange={files => { setEvidence(files); setError('') }}/>
      <button className="primary-button resolution-submit" type="submit" disabled={submitting || !note.trim()}>
        <CheckCircle2 size={16} />{submitting ? 'Submitting…' : 'Submit resolution'}
      </button>
      {error && <p className="form-error resolution-error" role="alert">{error}</p>}
    </form>
  )
}

function StudentFeedback({ item, onSubmitted }) {
  const [rating, setRating] = useState('')
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (item.feedback?.submittedAt) {
    return (
      <section className="student-feedback" aria-label="Submitted resolution feedback">
        <strong>Your satisfaction rating: {item.feedback.rating}/5</strong>
        {item.feedback.comment && <p>{item.feedback.comment}</p>}
        <time>{formatDateTime(item.feedback.submittedAt)}</time>
      </section>
    )
  }

  async function submitFeedback(event) {
    event.preventDefault()
    if (!rating) {
      setError('Choose a satisfaction rating before submitting.')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      await api(`/api/complaints/${item.id}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: Number(rating), comment }),
      })
      await onSubmitted()
    } catch (submitError) {
      setError(submitError.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="student-feedback" onSubmit={submitFeedback}>
      <strong>How satisfied are you with this resolution?</strong>
      <label>Rating
        <select value={rating} onChange={event => { setRating(event.target.value); setError('') }} required>
          <option value="">Select a rating</option>
          {[5, 4, 3, 2, 1].map(value => <option value={value} key={value}>{value} / 5</option>)}
        </select>
      </label>
      <label>Optional comment
        <textarea value={comment} maxLength="1000" rows="2" onChange={event => setComment(event.target.value)} placeholder="Share anything else about the resolution." />
      </label>
      <button className="compact-button" type="submit" disabled={submitting || !rating}>{submitting ? 'Submitting…' : 'Submit feedback'}</button>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  )
}

function StatCard({ title, value, icon: Icon, tone }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`}><Icon size={20}/></div>
      <div className="stat-main"><p>{title}</p><div><strong>{value}</strong></div></div>
    </div>
  )
}

function ImageEvidencePicker({ label, evidence, onChange, className = 'evidence-upload' }) {
  const [error, setError] = useState('')
  const previews = useMemo(() => evidence.map(file => ({ file, url: URL.createObjectURL(file) })), [evidence])

  useEffect(() => () => previews.forEach(item => URL.revokeObjectURL(item.url)), [previews])

  function addFiles(event) {
    const selected = Array.from(event.target.files || [])
    event.target.value = ''
    const invalid = selected.find(file => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    if (invalid) {
      setError(`${invalid.name} is not a supported image. Use JPEG, PNG, or WebP.`)
      return
    }
    const oversized = selected.find(file => file.size > 10 * 1024 * 1024)
    if (oversized) {
      setError(`${oversized.name} exceeds the 10 MB per-image limit.`)
      return
    }
    const next = [...evidence, ...selected.filter(file => !evidence.some(existing =>
      existing.name === file.name && existing.size === file.size && existing.lastModified === file.lastModified
    ))]
    if (next.length > 5) {
      setError('You can attach up to 5 images.')
      return
    }
    setError('')
    onChange(next)
  }

  function removeFile(file) {
    onChange(evidence.filter(item => item !== file))
    setError('')
  }

  return (
    <div className={`image-evidence-picker ${className}`}>
      <label>{label}<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={addFiles}/></label>
      {previews.length > 0 && <div className="evidence-preview-grid">{previews.map(({ file, url }) => (
        <div className="evidence-preview" key={`${file.name}-${file.lastModified}-${file.size}`}>
          <img src={url} alt={`Preview of ${file.name}`}/>
          <span title={file.name}>{file.name}</span>
          <button type="button" onClick={() => removeFile(file)} aria-label={`Remove ${file.name}`}><X size={14}/></button>
        </div>
      ))}</div>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  )
}

function EvidenceGallery({ evidence = [] }) {
  const evidenceKey = [...new Set(evidence)].join('\n')
  const [items, setItems] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    const paths = evidenceKey ? evidenceKey.split('\n') : []
    let active = true
    const objectUrls = []
    setItems([])
    setError('')
    if (!paths.length) return () => { active = false }
    const token = localStorage.getItem('campusmind_token')
    Promise.all(paths.map(async path => {
      const response = await fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      if (!response.ok) throw new Error('An evidence image could not be loaded with your current access.')
      const url = URL.createObjectURL(await response.blob())
      objectUrls.push(url)
      return { path, url }
    })).then(results => {
      if (active) setItems(results)
      else objectUrls.forEach(url => URL.revokeObjectURL(url))
    }).catch(loadError => {
      objectUrls.forEach(url => URL.revokeObjectURL(url))
      if (active) setError(loadError.message)
    })
    return () => {
      active = false
      objectUrls.forEach(url => URL.revokeObjectURL(url))
    }
  }, [evidenceKey])

  if (!evidenceKey) return null
  return <div className="evidence-gallery">
    {items.map(item => <a href={item.url} target="_blank" rel="noreferrer" key={item.path}><img src={item.url} alt="Complaint evidence"/><span>Open image</span></a>)}
    {error && <p className="form-error">{error}</p>}
  </div>
}

function AdditionalInformationForm({ onSubmit }) {
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (!note.trim()) return setError('Enter the requested information before sending.')
    setSubmitting(true)
    setError('')
    try {
      await onSubmit(note.trim())
      setNote('')
    } catch (submitError) {
      setError(submitError.message)
    } finally {
      setSubmitting(false)
    }
  }

  return <form className="additional-information-form" onSubmit={submit}>
    <strong>The department requested more information</strong>
    <textarea rows="3" maxLength="1000" value={note} onChange={event => setNote(event.target.value)} placeholder="Add the details the department asked for..." />
    <button className="compact-button" type="submit" disabled={submitting || !note.trim()}>{submitting ? 'Sending…' : 'Send information'}</button>
    {error && <p className="form-error" role="alert">{error}</p>}
  </form>
}

function ReportModal({ onClose, onSubmitted, initialLocation, initialArea }) {
  const [description, setDescription] = useState('')
  const [department, setDepartment] = useState('AI recommended')
  const [category, setCategory] = useState('AI recommended')
  const [location, setLocation] = useState(() => locations.includes(initialLocation) ? initialLocation : 'Block 1')
  const [area, setArea] = useState(initialArea || '')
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
      form.append('area', area.trim())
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
          <label>Room / Area<input type="text" maxLength="120" value={area} onChange={event => setArea(event.target.value)} placeholder="e.g. Room 204 or Laboratory" /></label>
        </div>
        <ImageEvidencePicker label="Image evidence (up to 5 images)" evidence={evidence} onChange={setEvidence}/>
        {error && <p className="form-error">{error}</p>}
        <div className="modal-actions"><button type="button" className="cancel-button" onClick={onClose}>Cancel</button><button type="submit" className="primary-button" disabled={submitting}>{submitting ? 'Submitting...' : 'Submit complaint'}</button></div>
        </>}
      </form>
    </div>
  )
}

function AuthModal({ onClose, onAuthenticated, required = false }) {
  const resetToken = useMemo(() => new URLSearchParams(window.location.search).get('reset') || '', [])
  const [mode, setMode] = useState(resetToken ? 'reset' : 'login')
  const [portal, setPortal] = useState('student')
  const [branch, setBranch] = useState(departments[0].name)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [facultyId, setFacultyId] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [rollNumber, setRollNumber] = useState('')
  const [accessKey, setAccessKey] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    if (mode === 'register' && portal === 'admin') {
      setError('Administrator accounts are provisioned through the secure setup process.')
      return
    }
    if (['register', 'reset'].includes(mode)) {
      if (password !== confirmPassword) {
        setError('Passwords do not match.')
        return
      }
      if (password.length < 8 || password.length > 72
        || !/[a-z]/.test(password)
        || !/[A-Z]/.test(password)
        || !/\d/.test(password)
        || !/[^A-Za-z0-9]/.test(password)) {
        setError('Use 8–72 characters with an uppercase letter, lowercase letter, number, and symbol.')
        return
      }
    }
    setBusy(true)
    try {
      const path = mode === 'login'
        ? '/api/auth/login'
        : mode === 'register'
          ? '/api/auth/register'
          : mode === 'forgot'
            ? '/api/auth/forgot-password'
            : '/api/auth/reset-password'
      const body = mode === 'login'
        ? {
          ...(portal === 'faculty' || portal === 'admin' ? { name } : {}),
          email,
          password,
          portal,
          ...(portal === 'faculty' || portal === 'department' ? { department: branch } : {}),
          ...(portal === 'department' ? { departmentId } : {}),
        }
        : mode === 'register'
          ? {
            name,
            email,
            password,
            confirmPassword,
            role: portal,
            ...(portal === 'student' ? { rollNumber, department: branch } : {}),
            ...(portal === 'faculty' ? { facultyId, department: branch, accessKey } : {}),
            ...(portal === 'department' ? { facultyId, department: branch, accessKey } : {}),
            ...(portal === 'admin' ? { accessKey } : {}),
          }
          : mode === 'forgot'
            ? { email }
            : { token: resetToken, password, confirmPassword }
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Authentication failed. Please try again.')
      if (mode === 'register') {
        setMode('login')
        setName('')
        setEmail('')
        setFacultyId('')
        setAccessKey('')
        setPassword('')
        setConfirmPassword('')
        setSuccess('Account created successfully. Sign in with your registered email and password.')
      } else if (mode === 'forgot') {
        setSuccess(data.message || 'If an active account uses this email, password reset instructions will be sent.')
      } else if (mode === 'reset') {
        const url = new URL(window.location.href)
        url.searchParams.delete('reset')
        window.history.replaceState({}, '', url)
        setMode('login')
        setPassword('')
        setConfirmPassword('')
        setSuccess('Password reset successfully. Sign in with your new password.')
      } else {
        onAuthenticated(data)
      }
    } catch (authError) {
      setError(authError instanceof TypeError
        ? 'Could not reach the sign-in service. Check your connection and try again.'
        : authError.message)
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
        <div className="auth-campus-gallery" aria-label="Campus highlights">
          {campusHighlights.slice(0, 4).map((item, index) => (
            <figure className={`auth-campus-photo${index === 0 ? ' auth-campus-photo-featured' : ''}`} key={item.title}>
              <img src={item.image} alt={item.title}/>
              <figcaption>{item.title}</figcaption>
            </figure>
          ))}
        </div>
      </aside>
      <main className="auth-main">
        {!required && <button type="button" className="auth-close" onClick={onClose}><X size={19}/></button>}
        <form className="auth-modal" onSubmit={submit}>
          <p className="eyebrow">{mode === 'login' ? 'CAMPUS PORTAL' : mode === 'register' ? 'NEW ACCOUNT' : mode === 'reset' ? 'PASSWORD RESET' : 'ACCOUNT RECOVERY'}</p>
          <h2>{mode === 'login' ? 'Welcome back' : mode === 'register' ? 'Create your account' : mode === 'reset' ? 'Choose a new password' : 'Forgot your password?'}</h2>
          <p className="auth-description">{mode === 'login'
            ? 'Sign in to your existing workspace.'
            : mode === 'register'
              ? portal === 'student'
                ? 'Create a student account.'
                : 'Use the authorized access key for your selected role.'
              : mode === 'reset'
                ? 'Enter a new password for your CampusMind account.'
                : 'Enter your account email. If it is registered, we will send password reset instructions.'}</p>
          {success && <p className="auth-success" role="status">{success}</p>}
          {mode === 'register' && <div className="role-picker register-role-picker" role="group" aria-label="Choose an account portal">
            {[['student', 'Student'], ['faculty', 'Faculty'], ['department', 'Department'], ['admin', 'Administrator']].map(([value, label]) => (
              <button key={value} type="button" className={portal === value ? 'selected' : ''} aria-pressed={portal === value} onClick={() => { setPortal(value); setAccessKey(''); setError('') }}>{label}</button>
            ))}
          </div>}
          {mode === 'register' && portal === 'faculty' && <p className="auth-registration-notice" role="note">Faculty access keys are issued individually by an administrator and can only be used for the assigned email, ID, and department.</p>}
          {mode === 'login' && <div className="role-picker" role="group" aria-label="Choose your login portal">
            {[['student', 'Student'], ['faculty', 'Faculty'], ['department', 'Department / HOD'], ['admin', 'Administrator']].map(([value, label]) => (
              <button key={value} type="button" className={portal === value ? 'selected' : ''} aria-pressed={portal === value} onClick={() => { setPortal(value); setDepartmentId(''); setError('') }}>{label}</button>
            ))}
          </div>}
          {mode === 'login' && ['faculty', 'department'].includes(portal) && <label>Branch
            <select value={branch} onChange={event => setBranch(event.target.value)}>
              {departments.map(item => <option value={item.name} key={item.name}>{item.name}</option>)}
            </select>
          </label>}
          {mode === 'login' && portal === 'department' && <label>Department ID<input value={departmentId} maxLength="50" onChange={event => setDepartmentId(event.target.value)} required placeholder="Enter your registered department ID" /></label>}
          {(mode === 'register' && portal !== 'admin' || mode === 'login' && ['faculty', 'admin'].includes(portal)) && <label>Full name<input autoComplete="name" value={name} maxLength="100" onChange={event => setName(event.target.value)} required placeholder="Enter your registered full name" /></label>}
          {mode !== 'reset' && !(mode === 'register' && portal === 'admin') && <label>{mode === 'register' && portal === 'department' ? 'Official email' : mode === 'login' && ['student', 'faculty'].includes(portal) ? 'Email or ID' : 'Email address'}<input type={mode === 'login' && ['student', 'faculty'].includes(portal) ? 'text' : 'email'} autoComplete={mode === 'login' ? 'username' : 'email'} value={email} maxLength="254" onChange={event => setEmail(event.target.value)} required placeholder={mode === 'login' && ['student', 'faculty'].includes(portal) ? 'Enter your email or registered ID' : 'name@college.edu'} /></label>}
          {mode === 'register' && portal === 'student' && <>
            <label>Roll Number<input value={rollNumber} maxLength="50" onChange={event => setRollNumber(event.target.value)} required placeholder="Enter your student roll number" /></label>
            <label>Department<select value={branch} onChange={event => setBranch(event.target.value)} required>
              {departments.map(item => <option value={item.name} key={item.name}>{item.name}</option>)}
            </select></label>
          </>}
          {mode === 'register' && portal === 'faculty' && <>
            <label>Faculty ID / Employee ID<input value={facultyId} maxLength="50" onChange={event => setFacultyId(event.target.value)} required placeholder="Enter your faculty or employee ID" /></label>
            <label>Department<select value={branch} onChange={event => setBranch(event.target.value)} required>
              {departments.map(item => <option value={item.name} key={item.name}>{item.name}</option>)}
            </select></label>
          </>}
          {mode === 'register' && portal === 'department' && <>
            <label>Department name<select value={branch} onChange={event => setBranch(event.target.value)} required>
              {departments.map(item => <option value={item.name} key={item.name}>{item.name}</option>)}
            </select></label>
            <label>HOD / Department ID<input value={facultyId} maxLength="50" onChange={event => setFacultyId(event.target.value)} required placeholder="Enter the department account ID" /></label>
          </>}
          {mode === 'register' && ['faculty', 'department'].includes(portal) && <label>{portal === 'faculty' ? 'Faculty access key' : 'Department access key'}<input type="password" autoComplete="off" value={accessKey} maxLength="256" onChange={event => setAccessKey(event.target.value)} required /></label>}
          {mode === 'register' && portal === 'admin' && <p className="auth-registration-notice" role="note">Administrator accounts cannot be created publicly. Use the secure administrator setup or ask an existing administrator to provision an account.</p>}
          {(['login', 'register', 'reset'].includes(mode) && !(mode === 'register' && portal === 'admin')) && <label className="auth-password-label">{mode === 'reset' ? 'New password' : 'Password'}
            <span className="auth-password-control">
              <input type={passwordVisible ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} maxLength="72" onChange={event => setPassword(event.target.value)} required minLength={mode === 'register' || mode === 'reset' ? '8' : undefined} placeholder={mode === 'login' ? 'Enter your password' : 'Create a secure password'} />
              <button type="button" className="auth-password-toggle" aria-label={passwordVisible ? 'Hide password' : 'Show password'} onClick={() => setPasswordVisible(value => !value)}>{passwordVisible ? <EyeOff size={17}/> : <Eye size={17}/>}</button>
            </span>
            {['register', 'reset'].includes(mode) && <small className="auth-password-hint">8–72 characters, including uppercase, lowercase, a number, and a symbol.</small>}
          </label>}
          {['register', 'reset'].includes(mode) && !(mode === 'register' && portal === 'admin') && <label className="auth-password-label">Confirm password
            <span className="auth-password-control">
              <input type={confirmPasswordVisible ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword} maxLength="72" onChange={event => setConfirmPassword(event.target.value)} required minLength="8" placeholder="Re-enter your password" />
              <button type="button" className="auth-password-toggle" aria-label={confirmPasswordVisible ? 'Hide confirm password' : 'Show confirm password'} onClick={() => setConfirmPasswordVisible(value => !value)}>{confirmPasswordVisible ? <EyeOff size={17}/> : <Eye size={17}/>}</button>
            </span>
          </label>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button auth-submit" type="submit" disabled={busy || mode === 'register' && portal === 'admin'}>{busy ? 'Please wait...' : mode === 'login' ? 'Sign in' : mode === 'register' ? portal === 'admin' ? 'Administrator setup required' : 'Create account' : mode === 'forgot' ? 'Send reset link' : 'Reset password'}</button>
          {mode === 'login' && <button type="button" className="auth-switch auth-forgot-link" disabled={busy} onClick={() => { setMode('forgot'); setError(''); setSuccess('') }}>Forgot password?</button>}
          <button type="button" className="auth-switch" disabled={busy} onClick={() => {
            const nextMode = mode === 'login' || mode === 'reset' ? 'register' : 'login'
            setMode(nextMode)
            if (nextMode === 'register') setPortal('student')
            setAccessKey('')
            setError('')
            setSuccess('')
            setConfirmPassword('')
          }}>
            {mode === 'login' ? 'New to CampusMind? Create an account' : 'Back to sign in'}
          </button>
        </form>
      </main>
    </div>
  )
}

export default App
