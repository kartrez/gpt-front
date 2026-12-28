/* Service worker для web-push уведомлений (Push API). Регистрируется в корне (scope '/')
   из composables/usePushNotifications.ts при включении уведомлений пользователем.
   Полезная нагрузка — JSON { title, body, url } (см. бэкенд WebPushSender). */

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch (e) {
    payload = { body: event.data ? event.data.text() : '' }
  }

  const title = payload.title || 'GPT Chat'
  const options = {
    body: payload.body || '',
    icon: '/android-chrome-192x192.png',
    badge: '/android-chrome-192x192.png',
    tag: payload.tag || 'gpt-chat-task',
    data: { url: payload.url || '/' }
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

/**
 * Адрес без `notice`, якоря и завершающего слэша: вкладка, открытая без них, — та же страница.
 * Остальные параметры сравниваются: вкладка с другим разговором (`/chat/`) — не та же страница,
 * её клик не трогает, а открывает новое окно.
 */
function notificationPageKey (href, base) {
  try {
    const url = new URL(href, base)
    url.searchParams.delete('notice')
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}${url.search}`
  } catch {
    return null
  }
}

/**
 * Окно с той же страницей, что в уведомлении. Чужую вкладку не уводим: человек мог в ней работать
 * (OpenSpec notify-unseen-task-failures). Нет такого окна — откроется новое.
 */
function findNotificationClient (clientList, targetHref) {
  const targetKey = notificationPageKey(targetHref)
  if (!targetKey) { return null }
  return clientList.find(item => item && 'focus' in item && notificationPageKey(item.url) === targetKey) || null
}

/** Адрес для той же страницы: она перейдёт по нему без перезагрузки (plugins/notice-read.client.ts). */
function notificationOpenMessage (target) {
  return { type: 'notification-open', url: `${target.pathname}${target.search}${target.hash}` }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || '/', self.location.origin)
  if (!['http:', 'https:'].includes(target.protocol)) { return }

  event.waitUntil((async () => {
    if (target.origin === self.location.origin) {
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const client = findNotificationClient(clientList, target.href)
      if (client) {
        try {
          // Вкладка той же страницы перейдёт по ссылке без перезагрузки: `?notice=` пометит запись прочитанной.
          if ('postMessage' in client) { client.postMessage(notificationOpenMessage(target)) }
          return await client.focus()
        } catch {
          // Вкладка могла закрыться — откроем новую.
        }
      }
    }
    return self.clients.openWindow(target.href)
  })())
})
