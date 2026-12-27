import { create } from 'zustand';
import type { LoginRequest, PublicUser, SignupRequest } from '@krikbuzz/shared';
import type { FriendlyApiError } from '../services/apiClient';
import { getCurrentUserApi, loginApi, logoutApi, refreshApi, signupApi } from '../services/authApi';
import { getAuthCallbacks, registerAuthCallbacks } from '../services/authSessionBridge';
import type { AuthState } from '../types/auth';
import { publishAuthBroadcast, subscribeAuthBroadcast } from '../utils/authBroadcast';

interface AuthActions {
  signup: (payload: SignupRequest) => Promise<boolean>;
  login: (payload: LoginRequest) => Promise<boolean>;
  logout: () => Promise<void>;
  setSession: (user: PublicUser, token: string) => void;
  clearSession: (notice?: string) => void;
  initializeAuth: () => Promise<void>;
  retryInitialize: () => Promise<void>;
  refreshSession: () => Promise<string | null>;
  clearError: () => void;
  clearNotice: () => void;
}

export type AuthStore = AuthState & AuthActions;

let inFlightRefresh: Promise<string | null> | null = null;
let inFlightInit: Promise<void> | null = null;

function isTransientNetworkOrServerError(err: unknown): boolean {
  const status = (err as FriendlyApiError | undefined)?.status;
  if (typeof status !== 'number') {
    return true;
  }
  return status >= 500 || status === 429;
}

async function withOptionalWebLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.locks &&
    typeof navigator.locks.request === 'function'
  ) {
    return navigator.locks.request(name, fn);
  }
  return fn();
}

export const useAuthStore = create<AuthStore>((set, get) => ({
  // Access tokens remain strictly in memory (no localStorage) for XSS defense.
  user: null,
  token: null,
  status: 'initializing',
  isLoading: false,
  error: null,
  initError: null,
  sessionNotice: null,
  sessionVersion: 0,

  setSession: (user, token) => {
    set((state) => ({
      user,
      token,
      status: 'authenticated',
      isLoading: false,
      error: null,
      initError: null,
      sessionNotice: null,
      sessionVersion: state.sessionVersion + 1,
    }));
  },

  clearSession: (notice) => {
    set((state) => ({
      user: null,
      token: null,
      status: 'anonymous',
      isLoading: false,
      initError: null,
      sessionNotice: notice ?? state.sessionNotice,
      sessionVersion: state.sessionVersion + 1,
    }));
  },

  clearError: () => set({ error: null }),
  clearNotice: () => set({ sessionNotice: null }),

  refreshSession: async () => {
    if (inFlightRefresh) {
      return inFlightRefresh;
    }

    const startVersion = get().sessionVersion;

    const promise = withOptionalWebLock('krikbuzz-auth-refresh', async () => {
      if (get().sessionVersion !== startVersion) {
        return get().token;
      }

      try {
        const res = await refreshApi();
        if (get().sessionVersion !== startVersion) {
          return null;
        }
        set((state) => ({
          user: res.user,
          token: res.token,
          status: 'authenticated',
          isLoading: false,
          error: null,
          initError: null,
          sessionNotice: null,
          sessionVersion: state.sessionVersion + 1,
        }));
        return res.token;
      } catch (err) {
        if (isTransientNetworkOrServerError(err)) {
          throw err;
        }
        return null;
      }
    }).finally(() => {
      if (inFlightRefresh === promise) {
        inFlightRefresh = null;
      }
    });

    inFlightRefresh = promise;
    return promise;
  },

  initializeAuth: async () => {
    if (inFlightInit) {
      return inFlightInit;
    }

    const initTask = (async () => {
      const { token, sessionVersion } = get();

      if (token) {
        set({ status: 'initializing', isLoading: true, initError: null });
        try {
          const { user } = await getCurrentUserApi();
          if (get().sessionVersion !== sessionVersion) {
            return;
          }
          set({
            user,
            status: 'authenticated',
            isLoading: false,
            error: null,
            initError: null,
          });
          return;
        } catch (err) {
          if (get().sessionVersion !== sessionVersion) {
            return;
          }
          if (isTransientNetworkOrServerError(err)) {
            set({
              status: 'error',
              isLoading: false,
              initError: 'Unable to reach the server to verify your session.',
            });
            return;
          }
        }
      }

      set({ status: 'initializing', isLoading: true, initError: null });
      const restoreVersion = get().sessionVersion;

      try {
        const restoredToken = await get().refreshSession();
        if (get().sessionVersion !== restoreVersion && restoredToken === null) {
          return;
        }
        if (!restoredToken) {
          // Guest visitor or expired refresh cookie — transition cleanly without an error banner.
          set({
            user: null,
            token: null,
            status: 'anonymous',
            isLoading: false,
            initError: null,
          });
        }
      } catch {
        if (get().sessionVersion !== restoreVersion) {
          return;
        }
        set({
          status: 'error',
          isLoading: false,
          initError: 'Unable to verify authentication session while offline or unreachable.',
        });
      }
    })().finally(() => {
      if (inFlightInit === initTask) {
        inFlightInit = null;
      }
    });

    inFlightInit = initTask;
    return initTask;
  },

  retryInitialize: async () => {
    await get().initializeAuth();
  },

  signup: async (payload) => {
    if (get().isLoading) {
      return false;
    }

    const requestVersion = get().sessionVersion;
    set({ isLoading: true, error: null, initError: null, sessionNotice: null });

    try {
      const result = await signupApi(payload);
      if (get().sessionVersion !== requestVersion) {
        return false;
      }
      set((state) => ({
        user: result.user,
        token: result.token,
        status: 'authenticated',
        isLoading: false,
        error: null,
        initError: null,
        sessionVersion: state.sessionVersion + 1,
      }));
      publishAuthBroadcast({ type: 'LOGIN' });
      return true;
    } catch (error) {
      if (get().sessionVersion !== requestVersion) {
        return false;
      }
      set({
        user: null,
        token: null,
        status: 'anonymous',
        isLoading: false,
        error: error instanceof Error ? error.message : 'Unable to create account.',
      });
      return false;
    }
  },

  login: async (payload) => {
    if (get().isLoading) {
      return false;
    }

    const requestVersion = get().sessionVersion;
    set({ isLoading: true, error: null, initError: null, sessionNotice: null });

    try {
      const result = await loginApi(payload);
      if (get().sessionVersion !== requestVersion) {
        return false;
      }
      set((state) => ({
        user: result.user,
        token: result.token,
        status: 'authenticated',
        isLoading: false,
        error: null,
        initError: null,
        sessionVersion: state.sessionVersion + 1,
      }));
      publishAuthBroadcast({ type: 'LOGIN' });
      return true;
    } catch (error) {
      if (get().sessionVersion !== requestVersion) {
        return false;
      }
      set({
        user: null,
        token: null,
        status: 'anonymous',
        isLoading: false,
        error: error instanceof Error ? error.message : 'Invalid email or password.',
      });
      return false;
    }
  },

  logout: async () => {
    // Advance sessionVersion immediately so any late in-flight refresh response cannot restore state.
    set((state) => ({
      isLoading: true,
      error: null,
      initError: null,
      sessionVersion: state.sessionVersion + 1,
    }));

    let remoteConfirmed = true;
    try {
      await logoutApi();
    } catch (err) {
      const status = (err as FriendlyApiError | undefined)?.status;
      if (status !== 401) {
        remoteConfirmed = false;
      }
    }

    set((state) => ({
      user: null,
      token: null,
      status: 'anonymous',
      isLoading: false,
      error: null,
      initError: null,
      sessionNotice: remoteConfirmed
        ? null
        : 'Signed out locally, but remote session revocation could not be confirmed.',
      sessionVersion: state.sessionVersion + 1,
    }));

    getAuthCallbacks().onClearUserCaches?.();
    publishAuthBroadcast({ type: 'LOGOUT' });
  },
}));

registerAuthCallbacks({
  getAccessToken: () => useAuthStore.getState().token,
  refreshAccessToken: () => useAuthStore.getState().refreshSession(),
  onUnauthorized: (message) => {
    useAuthStore.getState().clearSession(message);
    getAuthCallbacks().onClearUserCaches?.();
  },
  onForbidden: (message) => {
    useAuthStore.setState({ error: message });
  },
  onClearUserCaches: () => undefined,
});

subscribeAuthBroadcast((event) => {
  const store = useAuthStore.getState();
  if (event.type === 'LOGOUT') {
    store.clearSession();
    getAuthCallbacks().onClearUserCaches?.();
  } else if (event.type === 'LOGIN' && (store.status === 'anonymous' || store.status === 'error')) {
    void store.initializeAuth();
  }
});
