const CACHE_NAME = 'estehtian-studio-v4';
const SHARE_CACHE_NAME = 'estehtian-share-cache-v1';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-192x192.png',
  '/pwa-maskable-512x512.png',
  '/pwa-monochrome-192x192.png',
  '/apple-touch-icon.png',
  '/og-cover.png',
  '/screenshot-mobile.png',
  '/widgets/studio-template.json',
  '/widgets/studio-data.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_ASSETS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== SHARE_CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function updateStudioWidget(widget) {
  if (!self.widgets || !widget) return;
  try {
    const [templateRes, dataRes] = await Promise.all([
      fetch('/widgets/studio-template.json'),
      fetch('/widgets/studio-data.json'),
    ]);
    if (!templateRes.ok || !dataRes.ok) return;
    const [template, data] = await Promise.all([templateRes.text(), dataRes.text()]);
    await self.widgets.updateByTag(widget.definition.tag, { template, data });
  } catch {
    // Non-blocking widget refresh fallback
  }
}

self.addEventListener('widgetinstall', (event) => {
  event.waitUntil(updateStudioWidget(event.widget));
});

self.addEventListener('widgetresume', (event) => {
  event.waitUntil(updateStudioWidget(event.widget));
});

self.addEventListener('widgetclick', (event) => {
  if (event.action === 'open_studio' || !event.action) {
    event.waitUntil(self.clients.openWindow('/?section=ai-studio'));
  }
});

// Android / Web Push & Local Notification click routing
self.addEventListener('push', (event) => {
  let title = 'Estehtian Studio · AUTOTIKTOK';
  let body = 'Pembaruan konten TikTok tersedia.';
  let url = '/?section=core-dashboard';

  if (event.data) {
    try {
      const payload = event.data.json();
      if (payload && typeof payload === 'object') {
        if (typeof payload.title === 'string' && payload.title.trim()) title = payload.title.slice(0, 100);
        if (typeof payload.body === 'string' && payload.body.trim()) body = payload.body.slice(0, 240);
        if (typeof payload.url === 'string' && payload.url.startsWith('/')) url = payload.url;
      }
    } catch {
      const txt = event.data.text();
      if (txt) body = txt.slice(0, 240);
    }
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-monochrome-192x192.png',
      tag: 'autotiktok-push',
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetPath =
    event.notification.data && typeof event.notification.data.url === 'string' && event.notification.data.url.startsWith('/')
      ? event.notification.data.url
      : '/';
  const targetUrl = new URL(targetPath, self.location.origin).toString();

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  // Web Share Target POST /share-target handler
  if (request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(
      (async () => {
        try {
          const formData = await request.formData();
          const title = String(formData.get('title') || '').trim().slice(0, 140);
          const text = String(formData.get('text') || '').trim().slice(0, 200);
          const sharedUrl = String(formData.get('url') || '').trim().slice(0, 300);
          const media = formData.get('media');

          const target = new URL('/?section=ai-studio', self.location.origin);
          if (title) target.searchParams.set('share_title', title);
          if (text) target.searchParams.set('share_text', text);
          if (sharedUrl) target.searchParams.set('share_url', sharedUrl);

          if (media && typeof media === 'object' && 'name' in media) {
            const cache = await caches.open(SHARE_CACHE_NAME);
            await cache.put(
              '/shared-media-latest',
              new Response(media, {
                headers: {
                  'Content-Type': media.type || 'application/octet-stream',
                  'X-Shared-Filename': encodeURIComponent(String(media.name || 'shared-media')),
                },
              }),
            );
            target.searchParams.set('shared_file', String(media.name || 'media').slice(0, 100));
          }

          return Response.redirect(target.toString(), 303);
        } catch {
          return Response.redirect(new URL('/?section=ai-studio', self.location.origin).toString(), 303);
        }
      })(),
    );
    return;
  }

  if (request.method !== 'GET') return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname.startsWith('/.well-known/') || url.pathname.startsWith('/__/')) return;
  if (url.pathname === '/robots.txt' || url.pathname === '/sitemap.xml') return;
  if (
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/@') ||
    url.searchParams.has('v') ||
    url.searchParams.has('import')
  ) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('/index.html').then((cached) => cached || Response.error())),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached || Response.error());

      return cached || fetchPromise;
    }),
  );
});
