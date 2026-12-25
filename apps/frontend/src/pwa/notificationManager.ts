import { useCallback, useEffect, useState } from 'react';
import type { PushSubscriptionSummary } from '@krikbuzz/shared';
import { apiClient } from '../services/apiClient';
import { useAuth } from '../hooks/useAuth';
import { isIosDevice, isRunningStandalone } from './installManager';

export type NotificationFlowState =
  | 'UNSUPPORTED'
  | 'UNAVAILABLE'
  | 'DEFAULT'
  | 'REQUESTING'
  | 'GRANTED'
  | 'SUBSCRIBED'
  | 'DENIED'
  | 'ERROR'
  | 'DISABLED';

const SW_READY_TIMEOUT_MS = 5000;

async function resolvePushServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  let existing = await navigator.serviceWorker.getRegistration();
  if (!existing && !import.meta.env.PROD) {
    existing = await navigator.serviceWorker.register('/sw-push-dev.js', { scope: '/' });
  }

  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
  try {
    const readyPromise = navigator.serviceWorker.ready;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(
          new Error(
            'Push service worker did not become active in time. Reload the page and try again.',
          ),
        );
      }, SW_READY_TIMEOUT_MS);
    });
    return await Promise.race([readyPromise, timeoutPromise]);
  } finally {
    if (timeoutHandle !== undefined) {
      clearTimeout(timeoutHandle);
    }
  }
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function detectPushBrowserSupport(): {
  supported: boolean;
  requiresIosHomeScreen: boolean;
  reason: string | null;
} {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      requiresIosHomeScreen: false,
      reason: 'Browser window unavailable.',
    };
  }
  if (!window.isSecureContext) {
    return {
      supported: false,
      requiresIosHomeScreen: false,
      reason: 'Push notifications require HTTPS (or localhost during development).',
    };
  }
  if (isIosDevice() && !isRunningStandalone()) {
    return {
      supported: false,
      requiresIosHomeScreen: true,
      reason:
        'On iPhone/iPad, install Krikbuzz Live to your Home Screen first to enable wicket alerts.',
    };
  }
  if (
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    return {
      supported: false,
      requiresIosHomeScreen: false,
      reason: 'Web Push alerts are not supported in this browser.',
    };
  }
  return { supported: true, requiresIosHomeScreen: false, reason: null };
}

export function useWicketNotifications(matchId: string) {
  const { user, status: authStatus } = useAuth();
  const isAuthenticated = authStatus === 'authenticated' && Boolean(user);

  const support = detectPushBrowserSupport();
  const [flowState, setFlowState] = useState<NotificationFlowState>(() => {
    if (!support.supported) return 'UNSUPPORTED';
    if (Notification.permission === 'denied') return 'DENIED';
    if (Notification.permission === 'granted') return 'GRANTED';
    return 'DEFAULT';
  });
  const [errorMessage, setErrorMessage] = useState<string | null>(support.reason);
  const [subscriptions, setSubscriptions] = useState<PushSubscriptionSummary[]>([]);
  const [publicKeyConfigured, setPublicKeyConfigured] = useState<boolean>(true);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testFeedback, setTestFeedback] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    const currentSupport = detectPushBrowserSupport();
    if (!currentSupport.supported) {
      setFlowState('UNSUPPORTED');
      setErrorMessage(currentSupport.reason);
      return;
    }

    try {
      const keyRes = await apiClient.get<{
        publicKey: string | null;
        enabled: boolean;
        configured: boolean;
      }>('/notifications/public-key');
      if (!keyRes.data.configured || !keyRes.data.publicKey) {
        setPublicKeyConfigured(false);
        setFlowState('UNAVAILABLE');
        setErrorMessage('Wicket alerts are disabled until server VAPID keys are configured.');
        return;
      }
      setPublicKeyConfigured(true);
    } catch {
      setPublicKeyConfigured(false);
      setFlowState('UNAVAILABLE');
      return;
    }

    if (Notification.permission === 'denied') {
      setFlowState('DENIED');
      setErrorMessage('Notifications are blocked in browser site settings.');
      return;
    }

    let browserSub: PushSubscription | null = null;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        browserSub = await reg.pushManager.getSubscription();
      }
    } catch {
      browserSub = null;
    }

    if (isAuthenticated) {
      try {
        const statusRes = await apiClient.get<{ subscriptions: PushSubscriptionSummary[] }>(
          '/notifications/status',
        );
        const activeSubs = statusRes.data.subscriptions.filter((s) => s.enabled);
        setSubscriptions(statusRes.data.subscriptions);
        if (browserSub && activeSubs.length > 0) {
          setFlowState('SUBSCRIBED');
          setErrorMessage(null);
          return;
        }
        if (!browserSub && statusRes.data.subscriptions.length > 0 && activeSubs.length === 0) {
          setFlowState('DISABLED');
          return;
        }
      } catch {
        // Ignore transient status fetch issues
      }
    } else {
      setSubscriptions([]);
    }

    setFlowState(Notification.permission === 'granted' ? 'GRANTED' : 'DEFAULT');
  }, [isAuthenticated]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus, user?.id]);

  const enableNotifications = useCallback(async () => {
    const currentSupport = detectPushBrowserSupport();
    if (!currentSupport.supported) {
      setFlowState('UNSUPPORTED');
      setErrorMessage(currentSupport.reason);
      return;
    }
    if (!isAuthenticated) {
      setFlowState('ERROR');
      setErrorMessage('Sign in to save wicket alert subscriptions to your account.');
      return;
    }

    setFlowState('REQUESTING');
    setErrorMessage(null);
    setTestFeedback(null);

    try {
      const permission =
        Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();

      if (permission === 'denied') {
        setFlowState('DENIED');
        setErrorMessage(
          'Notification permission was denied. Enable notifications in your browser site settings if you change your mind.',
        );
        return;
      }
      if (permission !== 'granted') {
        setFlowState('DEFAULT');
        return;
      }

      const keyRes = await apiClient.get<{ publicKey: string | null; configured: boolean }>(
        '/notifications/public-key',
      );
      if (!keyRes.data.configured || !keyRes.data.publicKey) {
        setFlowState('UNAVAILABLE');
        setErrorMessage(
          'Wicket alerts are unavailable because server VAPID keys are not configured.',
        );
        return;
      }

      const reg = await resolvePushServiceWorkerRegistration();
      let pushSub = await reg.pushManager.getSubscription();
      if (!pushSub) {
        const keyArray = urlBase64ToUint8Array(keyRes.data.publicKey);
        pushSub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyArray.buffer as ArrayBuffer,
        });
      }

      const jsonSub = pushSub.toJSON();
      if (!jsonSub.endpoint || !jsonSub.keys?.['p256dh'] || !jsonSub.keys?.['auth']) {
        throw new Error('Browser did not return valid Web Push encryption keys.');
      }

      await apiClient.post('/notifications/subscribe', {
        subscription: {
          endpoint: jsonSub.endpoint,
          expirationTime: jsonSub.expirationTime ?? null,
          keys: {
            p256dh: jsonSub.keys['p256dh'],
            auth: jsonSub.keys['auth'],
          },
        },
        matchId,
        currentMatchOnly: true,
      });

      await refreshStatus();
      setFlowState('SUBSCRIBED');
    } catch (err: unknown) {
      setFlowState('ERROR');
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to enable wicket push notifications.',
      );
    }
  }, [isAuthenticated, matchId, refreshStatus]);

  const disableNotifications = useCallback(async () => {
    setErrorMessage(null);
    setTestFeedback(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          await sub.unsubscribe();
        }
      }

      if (isAuthenticated && subscriptions.length > 0) {
        await Promise.allSettled(
          subscriptions.map((s) => apiClient.delete(`/notifications/subscriptions/${s.id}`)),
        );
      }

      setSubscriptions([]);
      setFlowState('DISABLED');
    } catch (err: unknown) {
      setFlowState('ERROR');
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to disable wicket notifications cleanly.',
      );
    }
  }, [isAuthenticated, subscriptions]);

  const sendTestAlert = useCallback(async () => {
    setIsSendingTest(true);
    setTestFeedback(null);
    try {
      const res = await apiClient.post<{ sent: boolean; message: string }>('/notifications/test', {
        matchId,
      });
      setTestFeedback(res.data.message);
    } catch (err: unknown) {
      setTestFeedback(err instanceof Error ? err.message : 'Could not deliver test alert.');
    } finally {
      setIsSendingTest(false);
    }
  }, [matchId]);

  return {
    flowState,
    support,
    publicKeyConfigured,
    isAuthenticated,
    subscriptions,
    errorMessage,
    isSendingTest,
    testFeedback,
    enableNotifications,
    disableNotifications,
    sendTestAlert,
    refreshStatus,
  };
}
