import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkOnly } from 'workbox-strategies';

interface PrecacheEntryLike {
  url: string;
  revision: string | null;
}

declare global {
  interface Window {
    __WB_MANIFEST?: Array<PrecacheEntryLike | string>;
  }
}

interface SwWindowClientLike {
  id: string;
  url: string;
  focus(): Promise<SwWindowClientLike>;
  navigate?(url: string): Promise<SwWindowClientLike | null>;
  postMessage?(message: unknown): void;
}

interface SwExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SwPushEventLike extends SwExtendableEvent {
  data?: {
    json(): unknown;
    text(): string;
  } | null;
}

interface SwNotificationClickEventLike extends SwExtendableEvent {
  notification: Notification & { data?: unknown };
}

interface SwMessageEventLike extends SwExtendableEvent {
  data?: { type?: unknown } | null;
}

interface SwGlobalScope {
  __WB_MANIFEST: Array<PrecacheEntryLike | string>;
  location: Location;
  registration: ServiceWorkerRegistration;
  clients: {
    matchAll(options?: {
      type?: 'window';
      includeUncontrolled?: boolean;
    }): Promise<SwWindowClientLike[]>;
    openWindow(url: string): Promise<SwWindowClientLike | null>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'message', listener: (event: SwMessageEventLike) => void): void;
  addEventListener(type: 'push', listener: (event: SwPushEventLike) => void): void;
  addEventListener(
    type: 'notificationclick',
    listener: (event: SwNotificationClickEventLike) => void,
  ): void;
}

const sw = globalThis as unknown as SwGlobalScope;

// Clean obsolete Workbox precaches cleanly across app updates
cleanupOutdatedCaches();
clientsClaim();

// Precache Vite-built shell, CSS, JS chunks, icons, and manifest
const manifestEntries = self.__WB_MANIFEST;
if (Array.isArray(manifestEntries)) {
  precacheAndRoute(manifestEntries);

  // Auth and private API routes must never be cached by Service Worker
  registerRoute(
    ({ url }) => url.pathname.startsWith('/api/') || url.pathname === '/ws',
    new NetworkOnly(),
  );

  // Static image & font assets
  registerRoute(
    ({ request }) => request.destination === 'image' || request.destination === 'font',
    new CacheFirst({
      cacheName: 'krikbuzz-static-assets-v1',
      plugins: [
        new ExpirationPlugin({
          maxEntries: 60,
          maxAgeSeconds: 30 * 24 * 60 * 60,
        }),
      ],
    }),
  );

  // SPA offline shell navigation fallback — explicitly excludes /api/*, /ws, and /sw.js
  const navigationHandler = createHandlerBoundToURL('/index.html');
  const navigationRoute = new NavigationRoute(navigationHandler, {
    denylist: [/^\/api\//, /^\/ws(?:\?|$)/, /^\/sw\.js$/],
  });
  registerRoute(navigationRoute);
}

sw.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    void sw.skipWaiting();
  }
});

export function sanitizeSameOriginNotificationUrl(rawUrl: unknown, origin: string): string {
  if (typeof rawUrl !== 'string') {
    return '/';
  }
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/';
  }
  try {
    const resolved = new URL(trimmed, origin);
    if (resolved.origin !== origin) {
      return '/';
    }
    return `${resolved.pathname}${resolved.search}`;
  } catch {
    return '/';
  }
}

interface ParsedWicketPushData {
  type: 'wicket';
  title: string;
  body: string;
  url: string;
  tag: string;
  expiresAt?: string;
}

export function parseIncomingPushPayload(raw: unknown): ParsedWicketPushData | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const record = raw as Record<string, unknown>;
  if (record['type'] !== 'wicket') {
    return null;
  }
  const title =
    typeof record['title'] === 'string' && record['title'].trim()
      ? record['title'].trim().slice(0, 120)
      : 'WICKET! Krikbuzz Live';
  const body =
    typeof record['body'] === 'string' && record['body'].trim()
      ? record['body'].trim().slice(0, 240)
      : 'A wicket has fallen in the live match.';
  const tag =
    typeof record['tag'] === 'string' && record['tag'].trim()
      ? record['tag'].trim().slice(0, 64)
      : 'krikbuzz-wicket';
  const url = sanitizeSameOriginNotificationUrl(
    record['url'],
    sw.location?.origin ?? 'http://localhost',
  );
  const expiresAt = typeof record['expiresAt'] === 'string' ? record['expiresAt'] : undefined;

  if (expiresAt) {
    const expMs = Date.parse(expiresAt);
    if (Number.isFinite(expMs) && expMs < Date.now() - 5000) {
      return null;
    }
  }

  return { type: 'wicket', title, body, url, tag, ...(expiresAt ? { expiresAt } : {}) };
}

sw.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      if (!event.data) {
        return;
      }

      let rawPayload: unknown;
      try {
        rawPayload = event.data.json();
      } catch {
        return;
      }

      const parsed = parseIncomingPushPayload(rawPayload);
      if (!parsed) {
        return;
      }

      await sw.registration.showNotification(parsed.title, {
        body: parsed.body,
        icon: '/icons/icon-192.png',
        badge: '/icons/badge-72.png',
        tag: parsed.tag,
        renotify: Boolean(
          typeof rawPayload === 'object' &&
          rawPayload !== null &&
          (rawPayload as Record<string, unknown>)['renotify'],
        ),
        requireInteraction: false,
        data: {
          url: parsed.url,
          tag: parsed.tag,
        },
      } as NotificationOptions);

      const windowClients = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of windowClients) {
        if (client.url.startsWith(sw.location.origin)) {
          client.postMessage?.({
            type: 'PUSH_NOTIFICATION_RECEIVED',
            title: parsed.title,
            body: parsed.body,
            url: parsed.url,
            tag: parsed.tag,
          });
        }
      }
    })(),
  );
});

sw.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data =
    event.notification.data && typeof event.notification.data === 'object'
      ? (event.notification.data as Record<string, unknown>)
      : {};
  const targetRelativeUrl = sanitizeSameOriginNotificationUrl(
    data['url'],
    sw.location?.origin ?? 'http://localhost',
  );
  const fullTargetUrl = new URL(targetRelativeUrl, sw.location.origin).toString();

  event.waitUntil(
    (async () => {
      const windowClients = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        if (client.url.startsWith(sw.location.origin)) {
          await client.focus();
          if (typeof client.navigate === 'function') {
            try {
              await client.navigate(fullTargetUrl);
              return;
            } catch {
              // Fallback to postMessage below
            }
          }
          client.postMessage?.({ type: 'NOTIFICATION_NAVIGATE', url: targetRelativeUrl });
          return;
        }
      }

      await sw.clients.openWindow(fullTargetUrl);
    })(),
  );
});
