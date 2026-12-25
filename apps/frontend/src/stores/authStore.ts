import { create } from 'zustand';
import type { LoginRequest, PublicUser, SignupRequest } from '@krikbuzz/shared';
import { getCurrentUserApi, loginApi, logoutApi, signupApi } from '../services/authApi';
import { registerAuthCallbacks } from '../services/authSessionBridge';
import type { AuthState } from '../types/auth';

interface AuthActions {
  signup: (payload: SignupRequest) => Promise<boolean>;
  login: (payload: LoginRequest) => Promise<boolean>;
  logout: () => Promise<void>;
  setSession: (user: PublicUser, token: string) => void;
  clearSession: (notice?: string) => void;
  initializeAuth: () => Promise<void>;
  clearError: () => void;
  clearNotice: () => void;
}

export type AuthStore = AuthState & AuthActions;

export const useAuthStore = create<AuthStore>((set, get) => ({
  // Access tokens remain strictly in memory (no localStorage) for XSS defense.
  user: null,
  token: null,
  status: 'initializing',
  isLoading: false,
  error: null,
  sessionNotice: null,
  sessionVersion: 0,

  setSession: (user, token) => {
    set((state) => ({
      user,
      token,
      status: 'authenticated',
      isLoading: false,
      error: null,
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
      sessionNotice: notice ?? state.sessionNotice,
      sessionVersion: state.sessionVersion + 1,
    }));
  },

  clearError: () => set({ error: null }),
  clearNotice: () => set({ sessionNotice: null }),

  initializeAuth: async () => {
    const { token, sessionVersion } = get();
    if (!token) {
      set({ status: 'anonymous', isLoading: false });
      return;
    }

    set({ status: 'initializing', isLoading: true });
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
      });
    } catch {
      if (get().sessionVersion !== sessionVersion) {
        return;
      }
      set((state) => ({
        user: null,
        token: null,
        status: 'anonymous',
        isLoading: false,
        sessionVersion: state.sessionVersion + 1,
      }));
    }
  },

  signup: async (payload) => {
    if (get().isLoading) {
      return false;
    }

    const requestVersion = get().sessionVersion;
    set({ isLoading: true, error: null, sessionNotice: null });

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
        sessionVersion: state.sessionVersion + 1,
      }));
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
    set({ isLoading: true, error: null, sessionNotice: null });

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
        sessionVersion: state.sessionVersion + 1,
      }));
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
    const activeToken = get().token;
    set({ isLoading: true, error: null });

    let remoteConfirmed = true;
    if (activeToken) {
      try {
        await logoutApi();
      } catch {
        remoteConfirmed = false;
      }
    }

    set((state) => ({
      user: null,
      token: null,
      status: 'anonymous',
      isLoading: false,
      error: null,
      sessionNotice: remoteConfirmed
        ? null
        : 'Signed out locally, but remote sign-out could not be confirmed.',
      sessionVersion: state.sessionVersion + 1,
    }));
  },
}));

registerAuthCallbacks({
  getAccessToken: () => useAuthStore.getState().token,
  onUnauthorized: (message) => {
    useAuthStore.getState().clearSession(message);
  },
  onForbidden: (message) => {
    useAuthStore.setState({ error: message });
  },
});
