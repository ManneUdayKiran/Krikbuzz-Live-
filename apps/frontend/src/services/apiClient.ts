import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ApiErrorBody } from '@krikbuzz/shared';
import { getFrontendEnv } from '../utils/env';
import { getAuthCallbacks } from './authSessionBridge';

const { apiBaseUrl } = getFrontendEnv();

export const apiClient = axios.create({
  baseURL: apiBaseUrl,
  timeout: 8000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export interface FriendlyApiError extends Error {
  status?: number;
  code?: string;
  retryAfterSeconds?: number;
}

function isIntendedApiTarget(config: InternalAxiosRequestConfig): boolean {
  const url = config.url ?? '';
  if (!url) {
    return true;
  }

  if (url.startsWith('/') && !url.startsWith('//')) {
    return true;
  }

  if (!/^https?:\/\//i.test(url)) {
    return true;
  }

  if (typeof window !== 'undefined') {
    try {
      const targetUrl = new URL(url, window.location.origin);
      const baseOrigin = new URL(apiBaseUrl, window.location.origin).origin;
      return targetUrl.origin === baseOrigin;
    } catch {
      return false;
    }
  }

  return false;
}

function isPublicAuthAttempt(url: string | undefined): boolean {
  if (!url) {
    return false;
  }
  return url.includes('/auth/login') || url.includes('/auth/signup');
}

function parseRetryAfter(headers: Record<string, unknown> | undefined): number | undefined {
  if (!headers) {
    return undefined;
  }
  const raw = headers['retry-after'] ?? headers['Retry-After'];
  if (typeof raw === 'string' || typeof raw === 'number') {
    const parsed = Number.parseInt(String(raw), 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return undefined;
}

export function extractApiErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const axiosErr = error as AxiosError<ApiErrorBody>;
    const status = axiosErr.response?.status;
    const serverMessage = axiosErr.response?.data?.error?.message;

    if (!axiosErr.response) {
      return 'Unable to reach the server. Please check your connection and try again.';
    }

    if (status === 429) {
      const retryAfter = parseRetryAfter(
        axiosErr.response.headers as Record<string, unknown> | undefined,
      );
      if (retryAfter) {
        return `Too many attempts. Please try again in ${retryAfter} seconds.`;
      }
      return serverMessage || 'Too many attempts. Please try again later.';
    }

    if (status === 500 || status === 503) {
      return serverMessage || 'Service is temporarily unavailable. Please try again shortly.';
    }

    if (serverMessage) {
      return serverMessage;
    }
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallback;
}

let interceptorsRegistered = false;

export function ensureApiInterceptorsRegistered(): void {
  if (interceptorsRegistered) {
    return;
  }
  interceptorsRegistered = true;

  apiClient.interceptors.request.use((config) => {
    if (isIntendedApiTarget(config)) {
      const token = getAuthCallbacks().getAccessToken();
      if (token) {
        config.headers.set('Authorization', `Bearer ${token}`);
      } else {
        config.headers.delete('Authorization');
      }
    }
    return config;
  });

  apiClient.interceptors.response.use(
    (response) => response,
    (error: AxiosError<ApiErrorBody>) => {
      const status = error.response?.status;
      const requestUrl = error.config?.url;
      const callbacks = getAuthCallbacks();

      if (status === 401 && !isPublicAuthAttempt(requestUrl)) {
        const hadToken = Boolean(callbacks.getAccessToken());
        if (hadToken) {
          callbacks.onUnauthorized('Your session has expired. Please sign in again.');
        }
      } else if (status === 403) {
        callbacks.onForbidden(
          error.response?.data?.error?.message ||
            'You do not have permission to perform this action.',
        );
      }

      const message = extractApiErrorMessage(error, 'Request failed');
      const wrapped = new Error(message) as FriendlyApiError;
      wrapped.status = status;
      wrapped.code = error.response?.data?.error?.code;
      wrapped.retryAfterSeconds = parseRetryAfter(
        error.response?.headers as Record<string, unknown> | undefined,
      );

      return Promise.reject(wrapped);
    },
  );
}

ensureApiInterceptorsRegistered();
