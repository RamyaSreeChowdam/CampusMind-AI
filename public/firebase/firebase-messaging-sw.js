importScripts('https://www.gstatic.com/firebasejs/10.12.5/firebase-app-compat.js')
importScripts('https://www.gstatic.com/firebasejs/10.12.5/firebase-messaging-compat.js')

const configParam = new URL(self.location.href).searchParams.get('config')
if (configParam) {
  try {
    firebase.initializeApp(JSON.parse(configParam))
    const messaging = firebase.messaging()

    messaging.onBackgroundMessage(payload => {
      const data = payload.data || {}
      self.registration.showNotification(data.title || 'CampusMind AI', {
        body: data.body || 'A campus complaint needs your attention.',
        icon: '/app-icon.svg',
        badge: '/app-icon.svg',
        tag: data.notificationId || data.complaintId || 'campusmind-notification',
        data: { complaintId: data.complaintId || '', notificationId: data.notificationId || '' },
        requireInteraction: data.priority === 'Critical',
      })
    })
  } catch (error) {
    console.error('Firebase messaging worker setup failed:', error)
  }
}

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const complaintId = event.notification.data?.complaintId
  const target = complaintId ? `/?complaint=${encodeURIComponent(complaintId)}` : '/'
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
    const existing = clients.find(client => new URL(client.url).origin === self.location.origin)
    if (existing) return existing.navigate(target).then(() => existing.focus())
    return self.clients.openWindow(target)
  }))
})
