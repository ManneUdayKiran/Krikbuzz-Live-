/* global self */
// Lightweight development-only Service Worker for Web Push testing under `vite` dev server.
// Intentionally has NO `fetch` handler so Vite HMR and dev module loading stay unaffected.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function sanitizeUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.startsWith('/') || rawUrl.startsWith('//')) {
    return '/';
  }
  return rawUrl;
}

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      if (!event.data) return;
      let parsed;
      try {
        parsed = event.data.json();
      } catch {
        return;
      }
      if (!parsed || typeof parsed !== 'object') return;
      const title =
        typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : null;
      if (!title) return;
      if (typeof parsed.expiresAt === 'string') {
        const exp = Date.parse(parsed.expiresAt);
        if (!Number.isNaN(exp) && Date.now() > exp) return;
      }

      const body = typeof parsed.body === 'string' ? parsed.body : '';
      const safeUrl = sanitizeUrl(parsed.url);
      const tag = typeof parsed.tag === 'string' ? parsed.tag : 'krikbuzz-push';

      await self.registration.showNotification(title, {
        body,
        icon: typeof parsed.icon === 'string' ? parsed.icon : '/icons/icon-192.png',
        badge: typeof parsed.badge === 'string' ? parsed.badge : '/icons/badge-72.png',
        tag,
        renotify: Boolean(parsed.renotify),
        data: { url: safeUrl },
      });

      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of windowClients) {
        client.postMessage({
          type: 'PUSH_NOTIFICATION_RECEIVED',
          title,
          body,
          url: safeUrl,
          tag,
        });
      }
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = sanitizeUrl(event.notification?.data?.url);

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of windowClients) {
        if ('focus' in client) {
          await client.focus();
          client.postMessage({ type: 'NOTIFICATION_NAVIGATE', url: targetUrl });
          return;
        }
      }
      await self.clients.openWindow(targetUrl);
    })(),
  );
});
