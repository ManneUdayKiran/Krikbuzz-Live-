import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider, CssBaseline } from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from '../App';
import { AppRouter } from '../routes/AppRouter';
import * as authApi from '../services/authApi';
import { apiClient } from '../services/apiClient';
import * as healthService from '../services/healthService';
import { useAuthStore } from '../stores/authStore';
import { krikbuzzTheme } from '../theme/theme';

function renderAtPath(initialPath: string) {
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

describe('Module 3 Frontend Auth Tests (1–20)', () => {
  beforeEach(() => {
    vi.spyOn(healthService, 'fetchBackendHealth').mockResolvedValue({ status: 'ok' });
    vi.spyOn(authApi, 'refreshApi').mockRejectedValue(
      Object.assign(new Error('No session'), { status: 401 }),
    );
    useAuthStore.setState({
      user: null,
      token: null,
      status: 'anonymous',
      isLoading: false,
      error: null,
      initError: null,
      sessionNotice: null,
      sessionVersion: 0,
    });
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('1. renders login page at /login', () => {
    renderAtPath('/login');
    expect(screen.getByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password/i)).toBeInTheDocument();
  });

  it('2. renders signup page at /signup', () => {
    renderAtPath('/signup');
    expect(screen.getByRole('heading', { name: /join krikbuzz live/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/full name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^confirm password/i)).toBeInTheDocument();
  });

  it('3, 4 & 5. displays required field, invalid email, and password mismatch errors', async () => {
    const user = userEvent.setup({ delay: null });
    renderAtPath('/signup');

    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByText(/name must be at least/i)).toBeInTheDocument();
    expect(screen.getByText(/email is required/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/full name/i), 'Uday Kiran');
    await user.type(screen.getByLabelText(/email address/i), 'invalid-email');
    await user.type(screen.getByLabelText(/^password/i), 'ValidLongPassword123!');
    await user.type(screen.getByLabelText(/^confirm password/i), 'DifferentPassword123!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
  });

  it('6. toggles password visibility cleanly', async () => {
    const user = userEvent.setup({ delay: null });
    renderAtPath('/login');

    const passwordInput = screen.getByLabelText(/^password/i) as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    await user.click(screen.getByRole('button', { name: /show password/i }));
    expect(passwordInput.type).toBe('text');

    await user.click(screen.getByRole('button', { name: /hide password/i }));
    expect(passwordInput.type).toBe('password');
  });

  it('7. successful signup updates Zustand store in memory without localStorage', async () => {
    const user = userEvent.setup({ delay: null });
    const signupSpy = vi.spyOn(authApi, 'signupApi').mockResolvedValueOnce({
      token: 'jwt-signup-token',
      user: {
        id: 'u-1',
        name: 'Uday Kiran',
        email: 'uday@example.com',
        role: 'fan',
      },
    });

    renderAtPath('/signup');
    await user.type(screen.getByLabelText(/full name/i), 'Uday Kiran');
    await user.type(screen.getByLabelText(/email address/i), 'uday@example.com');
    await user.type(screen.getByLabelText(/^password/i), 'ExamplePassword123!');
    await user.type(screen.getByLabelText(/^confirm password/i), 'ExamplePassword123!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(useAuthStore.getState().status).toBe('authenticated');
    });

    expect(signupSpy).toHaveBeenCalledWith({
      name: 'Uday Kiran',
      email: 'uday@example.com',
      password: 'ExamplePassword123!',
    });
    expect(useAuthStore.getState().token).toBe('jwt-signup-token');
    expect(localStorage.length).toBe(0);
  });

  it('8. successful login updates Zustand store', async () => {
    const user = userEvent.setup({ delay: null });
    vi.spyOn(authApi, 'loginApi').mockResolvedValueOnce({
      token: 'jwt-login-token',
      user: {
        id: 'u-2',
        name: 'Test Fan',
        email: 'fan@example.com',
        role: 'fan',
      },
    });

    renderAtPath('/login');
    await user.type(screen.getByLabelText(/email address/i), 'fan@example.com');
    await user.type(screen.getByLabelText(/^password/i), 'ExamplePassword123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(useAuthStore.getState().status).toBe('authenticated');
    });
    expect(useAuthStore.getState().user?.email).toBe('fan@example.com');
  });

  it('9, 10 & 11. shows invalid credential errors, prevents duplicate submissions while loading, and handles network errors', async () => {
    const user = userEvent.setup({ delay: null });
    let rejectPending!: (err: Error) => void;
    const loginSpy = vi.spyOn(authApi, 'loginApi').mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectPending = reject;
        }),
    );

    renderAtPath('/login');
    await user.type(screen.getByLabelText(/email address/i), 'fan@example.com');
    await user.type(screen.getByLabelText(/^password/i), 'WrongPassword123!');

    const submitButton = screen.getByRole('button', { name: /sign in/i });
    await user.click(submitButton);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /signing in/i })).toBeDisabled();
    });

    const pendingButton = screen.getByRole('button', { name: /signing in/i });
    expect(pendingButton).toBeDisabled();
    fireEvent.click(pendingButton);
    expect(loginSpy).toHaveBeenCalledTimes(1);

    rejectPending(new Error('Invalid email or password'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/invalid email or password/i);

    loginSpy.mockRejectedValueOnce(
      new Error('Unable to reach the server. Please check your connection and try again.'),
    );
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to reach the server/i);
  });

  it('12 & 16. authenticated header displays user info and logout clears auth state', async () => {
    const user = userEvent.setup({ delay: null });
    const logoutSpy = vi
      .spyOn(authApi, 'logoutApi')
      .mockResolvedValueOnce({ message: 'Logged out successfully' });

    useAuthStore.getState().setSession(
      {
        id: 'u-3',
        name: 'Virat Supporter',
        email: 'virat@example.com',
        role: 'fan',
      },
      'jwt-token-3',
    );

    renderAtPath('/');
    expect(screen.getByText('Virat Supporter')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /virat supporter/i }));
    await user.click(await screen.findByRole('menuitem', { name: /logout/i }));

    await waitFor(() => {
      expect(useAuthStore.getState().status).toBe('anonymous');
    });
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().token).toBeNull();
  });

  it('13. protected route redirects guests to /login', async () => {
    renderAtPath('/account');
    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
  });

  it('14. admin route rejects fan users without logging them out', async () => {
    useAuthStore.getState().setSession(
      {
        id: 'u-4',
        name: 'Ordinary Fan',
        email: 'fan@example.com',
        role: 'fan',
      },
      'jwt-fan-token',
    );

    renderAtPath('/admin');
    expect(await screen.findByText(/access denied/i)).toBeInTheDocument();
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('15. admin route allows administrator users', async () => {
    useAuthStore.getState().setSession(
      {
        id: 'u-5',
        name: 'Match Admin',
        email: 'admin@example.com',
        role: 'admin',
      },
      'jwt-admin-token',
    );

    renderAtPath('/admin');
    expect(await screen.findByText(/krikbuzz admin/i, {}, { timeout: 10000 })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: /admin overview/i }, { timeout: 10000 }),
    ).toBeInTheDocument();
  });

  it('17 & 18. guest header renders Login and Sign up buttons and public homepage remains accessible', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /^login$/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^sign up$/i })).toBeInTheDocument();
    });
    expect(
      screen.getByRole('heading', { name: /krikbuzz live match centre/i }),
    ).toBeInTheDocument();
  });

  it('19 & 20. HTTP 403 preserves valid session while HTTP 401 on protected API clears session', async () => {
    useAuthStore.getState().setSession(
      {
        id: 'u-6',
        name: 'Session Fan',
        email: 'session@example.com',
        role: 'fan',
      },
      'jwt-session-token',
    );

    const originalAdapter = apiClient.defaults.adapter;
    try {
      const { AxiosError } = await import('axios');
      apiClient.defaults.adapter = async (config) => {
        throw new AxiosError('Forbidden', 'ERR_BAD_REQUEST', config, undefined, {
          status: 403,
          statusText: 'Forbidden',
          headers: {},
          config,
          data: { error: { code: 'FORBIDDEN', message: 'Denied' } },
        });
      };

      await expect(apiClient.post('/matches/demo/simulate')).rejects.toThrow();
      expect(useAuthStore.getState().status).toBe('authenticated');
      expect(useAuthStore.getState().token).toBe('jwt-session-token');

      apiClient.defaults.adapter = async (config) => {
        throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
          status: 401,
          statusText: 'Unauthorized',
          headers: {},
          config,
          data: { error: { code: 'TOKEN_EXPIRED', message: 'Expired' } },
        });
      };

      await expect(apiClient.get('/auth/me')).rejects.toThrow();
      expect(useAuthStore.getState().status).toBe('anonymous');
      expect(useAuthStore.getState().token).toBeNull();
      expect(useAuthStore.getState().sessionNotice).toMatch(/session has expired/i);
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });
});
