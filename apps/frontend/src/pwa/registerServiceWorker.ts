import { create } from 'zustand';
import { Workbox } from 'workbox-window';

export interface InAppPushBanner {
  id: string;
  title: string;
  body: string;
  url: string;
}

interface ServiceWorkerState {
  isRegistered: boolean;
  needRefresh: boolean;
  offlineReady: boolean;
  registrationError: string | null;
  wbInstance: Workbox | null;
  latestPushNotification: InAppPushBanner | null;
  dismissPushNotification: () => void;
  setState: (partial: Partial<ServiceWorkerState>) => void;
}

export const useServiceWorkerStore = create<ServiceWorkerState>((set) => ({
  isRegistered: false,
  needRefresh: false,
  offlineReady: false,
  registrationError: null,
  wbInstance: null,
  latestPushNotification: null,
  dismissPushNotification: () => set({ latestPushNotification: null }),
  setState: (partial) => set(partial),
}));

let registeredOnce = false;

export function registerKrikbuzzServiceWorker(): void {
  if (registeredOnce) {
    return;
  }
  const pwaEnabled = import.meta.env.VITE_PWA_ENABLED !== 'false';
  if (!pwaEnabled || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  registeredOnce = true;

  const attachNotificationNavigationListener = () => {
    navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
      const payload = event.data as {
        type?: unknown;
        url?: unknown;
        title?: unknown;
        body?: unknown;
        tag?: unknown;
      } | null;
      if (!payload || typeof payload !== 'object') {
        return;
      }
      if (
        payload.type === 'NOTIFICATION_NAVIGATE' &&
        typeof payload.url === 'string' &&
        payload.url.startsWith('/') &&
        !payload.url.startsWith('//')
      ) {
        window.history.pushState({}, '', payload.url);
        window.dispatchEvent(new PopStateEvent('popstate'));
        return;
      }
      if (
        payload.type === 'PUSH_NOTIFICATION_RECEIVED' &&
        typeof payload.title === 'string' &&
        payload.title.trim().length > 0
      ) {
        const safeUrl =
          typeof payload.url === 'string' &&
          payload.url.startsWith('/') &&
          !payload.url.startsWith('//')
            ? payload.url
            : '/';
        useServiceWorkerStore.getState().setState({
          latestPushNotification: {
            id: `${typeof payload.tag === 'string' ? payload.tag : 'push'}-${Date.now()}`,
            title: payload.title.trim(),
            body: typeof payload.body === 'string' ? payload.body : '',
            url: safeUrl,
          },
        });
      }
    });
  };

  // In Vite dev mode, register the lightweight push-only worker so Web Push works without interfering with HMR
  if (!import.meta.env.PROD) {
    attachNotificationNavigationListener();
    void navigator.serviceWorker
      .register('/sw-push-dev.js', { scope: '/' })
      .then((reg) => {
        if (reg) {
          useServiceWorkerStore.getState().setState({ isRegistered: true });
        }
      })
      .catch((err: unknown) => {
        useServiceWorkerStore.getState().setState({
          registrationError:
            err instanceof Error ? err.message : 'Dev push service worker registration failed',
        });
      });
    return;
  }

  try {
    const wb = new Workbox('/sw.js', { scope: '/' });
    useServiceWorkerStore.getState().setState({ wbInstance: wb });

    wb.addEventListener('installed', (event) => {
      if (!event.isUpdate) {
        useServiceWorkerStore.getState().setState({ isRegistered: true, offlineReady: true });
      }
    });

    wb.addEventListener('waiting', () => {
      useServiceWorkerStore.getState().setState({ needRefresh: true });
    });

    wb.addEventListener('controlling', () => {
      window.location.reload();
    });

    void wb
      .register()
      .then((reg) => {
        if (reg) {
          useServiceWorkerStore.getState().setState({ isRegistered: true });
        }
      })
      .catch((err: unknown) => {
        useServiceWorkerStore.getState().setState({
          registrationError:
            err instanceof Error ? err.message : 'Service worker registration failed',
        });
      });

    attachNotificationNavigationListener();
  } catch (err) {
    useServiceWorkerStore.getState().setState({
      registrationError:
        err instanceof Error ? err.message : 'Service worker initialization failed',
    });
  }
}

export async function applyPendingServiceWorkerUpdate(): Promise<void> {
  const { wbInstance } = useServiceWorkerStore.getState();
  if (!wbInstance) {
    return;
  }
  useServiceWorkerStore.getState().setState({ needRefresh: false });
  wbInstance.messageSkipWaiting();
}
