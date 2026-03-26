// ============================================
// Bunkly Service Worker v2
// ============================================

const CACHE_NAME = 'bunkly-v3';
const OFFLINE_URLS = [
  'index.html',
  'css/style.css',
  'js/storage.js',
  'js/ui.js',
  'js/app.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'manifest.json',
  'sw.js'
];

// ---- Install: pre-cache static assets (resilient) ----
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      // addAll is all-or-nothing — use individual adds to be resilient
      return Promise.allSettled(
        OFFLINE_URLS.map(url => cache.add(url).catch(e => console.warn('[SW] Failed to cache:', url, e)))
      );
    })
  );
  self.skipWaiting();
});

// ---- Activate: clean up old caches ----
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// ---- Background Sync: retry failed requests when network returns ----
self.addEventListener('sync', (event) => {
  if (event.tag === 'bunkly-attendance-sync') {
    event.waitUntil(
      // Notify open clients that network is back so they can refresh
      clients.matchAll({ type: 'window' }).then((clientList) => {
        clientList.forEach(client => client.postMessage({ type: 'NETWORK_RESTORED' }));
      })
    );
  }
});

// ---- Fetch: network-first for app files, cache-first for static assets ----
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // Always go to network for external APIs (Supabase, Google Fonts, etc.)
  if (
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('googleapis.com') ||
    url.hostname.includes('gstatic.com') ||
    url.hostname.includes('flaticon.com')
  ) {
    return;
  }

  // Network-first for HTML, JS, CSS — ensures fresh code on every load
  const isAppFile = (
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    event.request.mode === 'navigate'
  );

  if (isAppFile) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          // Update cache with fresh response
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => {
          // Offline fallback: serve from cache
          return caches.match(event.request).then(
            (cached) => cached || caches.match('/index.html')
          );
        })
    );
    return;
  }

  // Cache-first for everything else (icons, images, manifest)
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    })
  );
});


// ---- Periodic Background Sync: daily reminder ----
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'bunkly-daily-reminder') {
    event.waitUntil(sendDailyReminder());
  }
});

// ---- Main thread can trigger notification via postMessage ----
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SEND_REMINDER') {
    sendDailyReminder();
  }
});

// ---- Push (future Firebase FCM hook) ----
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || 'Bunkly';
  const body  = data.body  || '📚 Update your attendance today!';
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icons/icon-512.png',
      badge: '/icons/icon-192.png',
      tag: 'bunkly-reminder',
      renotify: false,
      data: { url: '/' }
    })
  );
});

// ---- Notification click: open / focus app ----
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow('/');
    })
  );
});

// ---- Core notification logic ----
async function sendDailyReminder() {
  const now  = new Date();
  const hour = now.getHours();

  // Only fire between 6 PM and 8 PM
  if (hour < 18 || hour >= 20) return;

  const today = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  const cache = await caches.open(CACHE_NAME);
  const stored = await cache.match('/__bunkly_last_notified__');
  const lastDate = stored ? await stored.text() : null;

  if (lastDate === today) return;

  const messages = [
    '📚 Update your attendance today!',
    '🔥 Don\'t break your streak! Log today\'s classes.',
    '⏱️ Quick check: mark today\'s classes in 10 seconds.'
  ];
  const body = messages[Math.floor(Math.random() * messages.length)];

  await self.registration.showNotification('Bunkly', {
    body,
    icon: '/icons/icon-512.png',
    badge: '/icons/icon-192.png',
    tag: 'bunkly-reminder',
    renotify: false,
    data: { url: '/' }
  });

  await cache.put('/__bunkly_last_notified__', new Response(today));
}
