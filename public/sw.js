// ==============================================================================
// WelGPT / WelBuddy Advanced Service Worker (Lock-Screen & Background Push Engine)
// ==============================================================================

const CACHE_NAME = 'welbuddy-sw-v5';
const PRECACHE_URLS = [
  '/',
  '/quiz',
  '/routine',
  '/download',
  '/manifest.json',
  '/logo-icon.png',
  '/logo-full.png',
];

// 1. Install Event: Pre-cache core app shell & skip waiting
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

// 2. Activate Event: Clean old caches and claim all clients immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
      .then(() => {
        console.log('[WelBuddy SW] Active and controlling clients (v5)');
      })
  );
});

// 2b. Offline-first / resilient fetch strategy (never intercepts /api/ or non-GET)
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/downloads/') ||
    url.pathname.startsWith('/_next/webpack-hmr')
  ) {
    return;
  }

  // Page navigations: Network-first with offline cache fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => null);
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const fallback = await caches.match('/');
          return fallback || Response.error();
        })
    );
    return;
  }

  // Static assets (_next/static, images, fonts, manifest): Stale-while-revalidate
  const isStaticAsset =
    url.pathname.startsWith('/_next/static/') ||
    /\.(?:png|jpg|jpeg|svg|webp|ico|woff2?|css|js|json)$/i.test(url.pathname);

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => null);
            }
            return res;
          })
          .catch(() => cached || Response.error());

        return cached || networkPromise;
      })
    );
  }
});

// 3. Push Event: Triggers when the phone is locked or app is closed (Apple APNs + Android FCM safe)
self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data = { body: event.data.text() };
    }
  }

  const title = data.title || 'WelBuddy AI • Health & Business Co-Pilot';
  const body = data.body || 'Your daily protocol is ready. Tap to align your nervous system and business focus.';
  const url = data.url || '/coach?tab=tasks';
  const tag = data.tag || 'welbuddy-alert-' + Date.now();

  // Avoid passing undefined properties so Safari / APNs Web Push renders reliably
  const options = {
    body,
    icon: data.icon || '/logo-icon.png',
    badge: data.badge || '/logo-icon.png',
    tag,
    renotify: true,
    requireInteraction: true,
    silent: false,
    vibrate: [250, 100, 250, 100, 250],
    data: {
      url,
      timestamp: Date.now(),
      ...data,
    },
    actions: [
      { action: 'open_routine', title: 'Open Routine' },
      { action: 'open_tasks', title: 'View Tasks' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  };

  if (data.image) {
    options.image = data.image;
  }

  event.waitUntil(
    Promise.allSettled([
      self.registration.showNotification(title, options),
      self.navigator?.setAppBadge ? self.navigator.setAppBadge(1) : Promise.resolve(),
    ])
  );
});

// 4. Notification Click Event: Wakes up phone and opens the app to the right destination
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const clearBadgePromise = self.navigator?.clearAppBadge
    ? self.navigator.clearAppBadge().catch(() => null)
    : Promise.resolve();

  if (event.action === 'dismiss') {
    event.waitUntil(clearBadgePromise);
    return;
  }

  let targetUrl = event.notification.data?.url || '/coach';
  if (event.action === 'open_routine') {
    targetUrl = '/routine';
  } else if (event.action === 'open_tasks') {
    targetUrl = '/coach?tab=tasks';
  }

  event.waitUntil(
    Promise.all([
      clearBadgePromise,
      clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            if ('navigate' in client) {
              client.navigate(targetUrl);
            }
            return client.focus();
          }
        }
        if (clients.openWindow) {
          return clients.openWindow(targetUrl);
        }
      }),
    ])
  );
});

// 5. Message Event: Handles test countdowns and local background scheduling
self.addEventListener('message', (event) => {
  const { data } = event;
  if (!data || !data.type) return;

  if (data.type === 'SCHEDULE_LOCKSCREEN_NOTIFICATION') {
    const delayMs = Math.max(1000, Number(data.delayMs) || 5000);
    const title = data.title || 'WelBuddy AI • Lock Screen Verification 🔒';
    const body = data.body || 'Success! WelBuddy delivers notifications even when your phone is locked.';
    const url = data.url || '/coach?tab=tasks';

    // Keep service worker alive in background until the timer completes
    const schedulePromise = new Promise((resolve) => {
      setTimeout(async () => {
        try {
          await self.registration.showNotification(title, {
            body: body,
            icon: '/logo-icon.png',
            badge: '/logo-icon.png',
            tag: data.tag || 'welbuddy-lockscreen-test',
            renotify: true,
            requireInteraction: true,
            vibrate: [300, 150, 300, 150, 300],
            data: { url: url },
            actions: [
              { action: 'open_tasks', title: 'Open WelBuddy ⚡' },
              { action: 'dismiss', title: 'Dismiss' }
            ]
          });
        } catch (err) {
          console.error('[WelBuddy SW] Failed to show scheduled notification:', err);
        }
        resolve(null);
      }, delayMs);
    });

    event.waitUntil(schedulePromise);
  } else if (data.type === 'SHOW_NOTIFICATION_NOW') {
    const title = data.title || 'WelBuddy AI Alert ⚡';
    const body = data.body || 'Protocol reminder.';
    event.waitUntil(
      self.registration.showNotification(title, {
        body: body,
        icon: '/logo-icon.png',
        badge: '/logo-icon.png',
        tag: data.tag || 'welbuddy-instant-' + Date.now(),
        renotify: true,
        vibrate: [200, 100, 200],
        data: { url: data.url || '/coach' }
      })
    );
  }
});

function swUrlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

// 6. Push Subscription Change: Auto-recover rotated/expired Web Push subscriptions in background
self.addEventListener('pushsubscriptionchange', (event) => {
  const renewPromise = (async () => {
    try {
      let appServerKey = event.oldSubscription?.options?.applicationServerKey || null;
      if (!appServerKey) {
        const vapidRes = await fetch('/api/notifications/vapid');
        if (vapidRes.ok) {
          const vapidJson = await vapidRes.json();
          if (vapidJson?.publicKey) {
            appServerKey = swUrlBase64ToUint8Array(vapidJson.publicKey);
          }
        }
      }

      const subscribeOpts = appServerKey
        ? { userVisibleOnly: true, applicationServerKey: appServerKey }
        : { userVisibleOnly: true };

      const newSub = await self.registration.pushManager.subscribe(subscribeOpts);
      await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: newSub.toJSON(),
          userId: 'anonymous',
          platform: 'pwa_auto_renewed',
          userAgent: self.navigator?.userAgent || '',
        }),
      });
    } catch (err) {
      console.warn('[WelBuddy SW] pushsubscriptionchange renewal deferred:', err);
    }
  })();

  event.waitUntil(renewPromise);
});

// 7. Periodic Background Sync: Keep core routine shell fresh for installed Android PWAs
self.addEventListener('periodicsync', (event) => {
  if (event.tag !== 'welbuddy-protocol-sync') return;
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled([
        fetch('/').then((res) => (res && res.ok ? cache.put('/', res) : null)).catch(() => null),
        fetch('/routine').then((res) => (res && res.ok ? cache.put('/routine', res) : null)).catch(() => null),
      ])
    )
  );
});
