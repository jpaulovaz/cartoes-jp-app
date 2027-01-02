const STATIC_CACHE = 'acerttapay-static-v8.17.2-interface';
const RUNTIME_CACHE = 'acerttapay-runtime-v8.17.2-interface';
const OFFLINE_FALLBACK_URL = '/offline.html';
const PRECACHE_URLS = [
  OFFLINE_FALLBACK_URL,
  '/tailwind-utilities-v3.css?v=8.1.4',
  '/app.css?v=8.17.2',
  '/rebrand.css?v=8.6.1',
  '/people-social.css',
  '/settings-prototype.css',
  '/admin-prototype.css?v=8.10.1',
  '/design-system.css?v=8.15.1',
  '/ac-microinteractions-v8172.css?v=8.17.2',
  '/ac-microinteractions-v8172.js?v=8.17.2',
  '/form-sheet-v822.css?v=8.3.5',
  '/form-sheet-v823.js?v=8.6.0',
  '/pwa-sheet-gestures-v850.css?v=8.6.1',
  '/pwa-sheet-gestures-v850.js?v=8.6.0',
  '/desktop-drawer-v830.css?v=8.3.0',
  '/desktop-drawer-v830.js?v=8.3.0',
  '/detalhamento-v80.css?v=8.3.8',
  '/finance-control-v820.css?v=8.2.7',
  '/finance-control-v820.js?v=8.3.1',
  '/finance-quick-add-v820.css?v=8.6.1',
  '/finance-quick-add-v820.js?v=8.17.2',
  '/geral-v81.css?v=8.0.81',
  '/geral-v81.js',
  '/summary-v82.css?v=8.0.82',
  '/cards-overview-v83.css?v=8.0.83',
  '/cards-overview-v83.js?v=8.0.83',
  '/cards-wallet.css?v=8.17.2',
  '/cards-wallet.js?v=8.17.2',
  '/auth-access.css',
  '/final-screens.css',
  '/month-concept.css?v=8.17.2',
  '/month-live.css?v=8.12.1',
  '/purchase-unified-v835.css?v=8.6.0',
  '/financial-indicators-v836.css?v=8.6.0',
  '/month-action-continuity.js?v=8.12.1',
  '/month-filter-session.js',
  '/brand-mark.svg',
  '/brand-wallet.png',
  '/app.js?v=8.17.2',
  '/pluggy-institution-edit.js?v=8.15.1',
  '/pluggy-item-replacement-v8141.css?v=8.15.1',
  '/analytics-v813.css?v=8.17.2',
  '/acertta.css?v=8.11.1',
  '/acertta.js?v=8.11.1',
  '/acertta-personagem.png?v=8.10.2',
  '/acertta-rosto.png?v=8.10.2',
  '/acertta-consultando.gif?v=8.10.2',
  '/acertta-mark-128.png?v=8.6.1',
  '/acertta-mark-512.png?v=8.6.1',
  '/acertta-mark.svg?v=8.6.1',
  '/share-receipt-native-capture.js',
  '/sharing-duplicate-review.css',
  '/sharing-duplicate-review.js',
  '/sharing-group-review.css',
  '/sharing-group-review.js',
  '/settings-prototype.js?v=8.17.2',
  '/admin-prototype-catalog.js?v=8.1.5',
  '/admin-prototype.js?v=8.10.1',
  '/pwa-portrait.js',
  '/pluggy-tabs.js?v=8.17.2',
  '/manifest.json?v=8.6.1',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/favicon-32x32.png',
  '/favicon-16x16.png',
  '/favicon.ico',
  '/logo.png',
  '/institutions/default.svg'
];
const CACHEABLE_DESTINATIONS = new Set(['style', 'script', 'image', 'font', 'manifest']);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC_CACHE);
    await cache.addAll(PRECACHE_URLS);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(
      cacheNames
        .filter((cacheName) => ![STATIC_CACHE, RUNTIME_CACHE].includes(cacheName))
        .map((cacheName) => caches.delete(cacheName))
    );

    if (self.registration && 'navigationPreload' in self.registration) {
      try {
        await self.registration.navigationPreload.enable();
      } catch (error) {
        // Alguns navegadores simplesmente não suportam a feature.
      }
    }

    await self.clients.claim();
  })());
});

function isSameOrigin(url) {
  return url.origin === self.location.origin;
}

function shouldCacheResponse(response) {
  return !!response && (response.ok || response.type === 'opaque');
}

async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cachedResponse = await cache.match(request);

  const networkPromise = fetch(request)
    .then((networkResponse) => {
      if (shouldCacheResponse(networkResponse)) {
        return cache.put(request, networkResponse.clone()).then(() => networkResponse);
      }
      return networkResponse;
    });

  if (cachedResponse) {
    if (event && typeof event.waitUntil === 'function') {
      event.waitUntil(networkPromise.catch(() => undefined));
    }
    return cachedResponse;
  }

  try {
    return await networkPromise;
  } catch (error) {
    return Response.error();
  }
}

async function handleNavigationRequest(event) {
  try {
    const preloadResponse = await event.preloadResponse;
    if (preloadResponse) {
      return preloadResponse;
    }

    const networkResponse = await fetch(event.request);
    return networkResponse;
  } catch (error) {
    const offlineResponse = await caches.match(OFFLINE_FALLBACK_URL, { ignoreSearch: true });
    if (offlineResponse) {
      return offlineResponse;
    }

    return new Response('Sem internet no momento.', {
      status: 503,
      statusText: 'Offline',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') {
    return;
  }

  const requestUrl = new URL(request.url);

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigationRequest(event));
    return;
  }

  if (!isSameOrigin(requestUrl)) {
    return;
  }

  if (CACHEABLE_DESTINATIONS.has(request.destination)) {
    event.respondWith(staleWhileRevalidate(request, event));
  }
});

self.addEventListener('push', (event) => {
  let data = {};

  try {
    data = event.data ? event.data.json() : {};
  } catch (err) {
    data = { title: 'AcerttaPay', body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'AcerttaPay';
  const options = {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: {
      href: data.href || '/notifications'
    },
    tag: data.tag || undefined
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

function safePushNavigationHref(href) {
  const raw = String(href || '/notifications').trim();
  if (!raw.startsWith('/') || raw.startsWith('//') || /[\\\r\n]/.test(raw)) return '/geral';
  if (/^\/notifications\/\d+\/open(?:[?#]|$)/.test(raw)) return raw;
  // Pushes antigos eram publicados com links que podem ter ficado obsoletos.
  // O backend valida a notificacao historica antes de abrir sua antiga acao.
  if (/^\/(?:sharing\/|month(?:\/|$)|pluggy\/items\/|import\/pdf\/jobs\/|people\?friendRequest=)/.test(raw)) {
    return `/notifications/legacy/open?target=${encodeURIComponent(raw)}`;
  }
  if (/^\/month$/.test(raw)) return '/geral';
  return raw;
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const href = safePushNavigationHref(event.notification?.data?.href);

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          try {
            client.navigate(href);
          } catch (err) {
            // ignora falhas de navegação e tenta apenas focar
          }
          return client.focus();
        }
      }

      if (clients.openWindow) {
        return clients.openWindow(href);
      }

      return undefined;
    })
  );
});
