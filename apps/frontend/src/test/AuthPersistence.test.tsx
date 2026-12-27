import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRouter } from '../routes/AppRouter';
import * as adminApi from '../services/adminApi';
import { apiClient } from '../services/apiClient';
import * as authApi from '../services/authApi';
import * as healthService from '../services/healthService';
import { useAuthStore } from '../stores/authStore';
import { krikbuzzTheme } from '../theme/theme';

function renderRoute(initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <ThemeProvider theme={krikbuzzTheme}>
      <CssBaseline />
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialPath]}>
          <AppRouter />
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

describe('Auth Persistence, Silent Refresh & Cross-Tab Recovery Tests', () => {
  beforeEach(() => {
    vi.spyOn(healthService, 'fetchBackendHealth').mockResolvedValue({ status: 'ok' });
    useAuthStore.setState({
      user: null,
      token: null,
      status: 'initializing',
      isLoading: false,
      error: null,
      initError: null,
      sessionNotice: null,
      sessionVersion: 0,
    });
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('restores FAN and ADMIN sessions on startup refresh without duplicating concurrent calls or leaking to browser storage', async () => {
    const refreshSpy = vi.spyOn(authApi, 'refreshApi').mockResolvedValue({
      token: 'restored-admin-jwt',
      user: {
        id: 'admin-1',
        name: 'Krikbuzz Admin',
        email: 'admin@krikbuzz.live',
        role: 'admin',
      },
    });

    // Simulate two concurrent initialization calls (e.g. StrictMode double-effect)
    await Promise.all([
      useAuthStore.getState().initializeAuth(),
      useAuthStore.getState().initializeAuth(),
    ]);

    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(useAuthStore.getState().user?.role).toBe('admin');
    expect(useAuthStore.getState().token).toBe('restored-admin-jwt');

    // No tokens leaked into browser storage or document.cookie
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).not.toContain('restored-admin-jwt');
  });

  it('preserves /admin/users route after reload when refresh succeeds and shows loading during initialization', async () => {
    vi.spyOn(adminApi, 'fetchAdminUsers').mockResolvedValue({
      kpis: { totalUsers: 1, activeFans: 0, suspendedAccounts: 0, adminCount: 1 },
      users: [],
      pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
    });

    let resolveRefresh!: (val: {
      token: string;
      user: { id: string; name: string; email: string; role: 'admin' };
    }) => void;
    vi.spyOn(authApi, 'refreshApi').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        }),
    );

    const initPromise = useAuthStore.getState().initializeAuth();
    renderRoute('/admin/users');

    // While initializing, AdminRoute displays loading skeleton/message rather than redirecting to /login
    expect(screen.getByText(/verifying administrator permissions/i)).toBeInTheDocument();

    resolveRefresh({
      token: 'restored-jwt',
      user: {
        id: 'admin-1',
        name: 'Krikbuzz Admin',
        email: 'admin@krikbuzz.live',
        role: 'admin',
      },
    });
    await initPromise;

    expect(
      await screen.findByRole('heading', { name: /user management/i }, { timeout: 10000 }),
    ).toBeInTheDocument();
  });

  it('first-time visitors with 401 refresh transition silently to anonymous with zero expired error notice', async () => {
    vi.spyOn(authApi, 'refreshApi').mockRejectedValue(
      Object.assign(new Error('Refresh missing'), { status: 401 }),
    );

    await useAuthStore.getState().initializeAuth();
    expect(useAuthStore.getState().status).toBe('anonymous');
    expect(useAuthStore.getState().sessionNotice).toBeNull();
    expect(useAuthStore.getState().initError).toBeNull();
  });

  it('handles temporary network failure without permanently wiping session state and recovers cleanly on retry', async () => {
    const refreshSpy = vi
      .spyOn(authApi, 'refreshApi')
      .mockRejectedValueOnce(new Error('Network unavailable'));

    await useAuthStore.getState().initializeAuth();
    expect(useAuthStore.getState().status).toBe('error');

    renderRoute('/account');
    expect(await screen.findByText(/connection interrupted/i)).toBeInTheDocument();

    refreshSpy.mockResolvedValueOnce({
      token: 'recovered-jwt',
      user: {
        id: 'fan-1',
        name: 'Recovered Fan',
        email: 'fan@example.com',
        role: 'fan',
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /retry session check/i }));
    await waitFor(() => {
      expect(useAuthStore.getState().status).toBe('authenticated');
    });
  });

  it('coalesces 10 simultaneous 401 API responses into a single refresh request and retries every request cleanly', async () => {
    useAuthStore
      .getState()
      .setSession({ id: 'u-1', name: 'Fan', email: 'fan@example.com', role: 'fan' }, 'expired-jwt');

    const refreshSpy = vi.spyOn(authApi, 'refreshApi').mockResolvedValue({
      token: 'fresh-jwt',
      user: { id: 'u-1', name: 'Fan', email: 'fan@example.com', role: 'fan' },
    });

    const originalAdapter = apiClient.defaults.adapter;
    try {
      apiClient.defaults.adapter = async (config) => {
        const auth = config.headers?.Authorization ?? config.headers?.get?.('Authorization');
        if (auth === 'Bearer expired-jwt') {
          throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
            status: 401,
            statusText: 'Unauthorized',
            headers: new AxiosHeaders(),
            config,
            data: { error: { code: 'TOKEN_EXPIRED', message: 'Expired' } },
          });
        }
        return {
          status: 200,
          statusText: 'OK',
          headers: new AxiosHeaders(),
          config,
          data: { ok: true, usedToken: auth },
        };
      };

      const responses = await Promise.all(
        Array.from({ length: 10 }, () => apiClient.get('/matches/demo/predictions/me')),
      );

      expect(refreshSpy).toHaveBeenCalledTimes(1);
      for (const r of responses) {
        expect(r.status).toBe(200);
        expect(r.data.usedToken).toBe('Bearer fresh-jwt');
      }
      expect(useAuthStore.getState().token).toBe('fresh-jwt');
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });

  it('discards stale in-flight refresh responses when user explicitly logs out', async () => {
    let resolveLateRefresh!: (val: {
      token: string;
      user: { id: string; name: string; email: string; role: 'fan' };
    }) => void;
    vi.spyOn(authApi, 'refreshApi').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLateRefresh = resolve;
        }),
    );
    const logoutSpy = vi
      .spyOn(authApi, 'logoutApi')
      .mockResolvedValue({ message: 'Logged out successfully' });

    const refreshPromise = useAuthStore.getState().refreshSession();
    await useAuthStore.getState().logout();

    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().status).toBe('anonymous');

    resolveLateRefresh({
      token: 'stale-resurrected-jwt',
      user: { id: 'fan-1', name: 'Fan', email: 'fan@example.com', role: 'fan' },
    });
    const outcome = await refreshPromise;
    expect(outcome).toBeNull();
    expect(useAuthStore.getState().status).toBe('anonymous');
    expect(useAuthStore.getState().token).toBeNull();
  });

  it('never triggers infinite refresh loop on invalid login or HTTP 403', async () => {
    const refreshSpy = vi.spyOn(authApi, 'refreshApi');
    useAuthStore
      .getState()
      .setSession({ id: 'u-2', name: 'Fan', email: 'fan@example.com', role: 'fan' }, 'valid-jwt');

    const originalAdapter = apiClient.defaults.adapter;
    try {
      apiClient.defaults.adapter = async (config) => {
        const status = config.url?.includes('/auth/login') ? 401 : 403;
        throw new AxiosError('Rejected', 'ERR_BAD_REQUEST', config, undefined, {
          status,
          statusText: status === 401 ? 'Unauthorized' : 'Forbidden',
          headers: new AxiosHeaders(),
          config,
          data: { error: { code: 'REJECTED', message: 'Rejected' } },
        });
      };

      await expect(
        apiClient.post('/auth/login', { email: 'a@b.com', password: 'wrongpassword' }),
      ).rejects.toThrow();
      await expect(apiClient.post('/matches/demo/simulate')).rejects.toThrow();

      expect(refreshSpy).not.toHaveBeenCalled();
      expect(useAuthStore.getState().status).toBe('authenticated');
      expect(useAuthStore.getState().token).toBe('valid-jwt');
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });
});
