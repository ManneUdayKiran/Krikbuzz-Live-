import {
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH_DEMO,
  AUTH_PASSWORD_MIN_LENGTH_PROD,
  DEFAULT_WS_PATH,
  DEFAULT_WS_RECONNECT_INITIAL_MS,
  DEFAULT_WS_RECONNECT_MAX_MS,
} from '@krikbuzz/shared';
import type { FrontendEnv } from '../types/env';

function parsePositiveInt(raw: unknown, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(String(raw ?? fallback), 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
}

export function getFrontendEnv(): FrontendEnv {
  const authPasswordMinLength = parsePositiveInt(
    import.meta.env.VITE_AUTH_PASSWORD_MIN_LENGTH,
    AUTH_PASSWORD_MIN_LENGTH_PROD,
    AUTH_PASSWORD_MIN_LENGTH_DEMO,
    AUTH_PASSWORD_MAX_LENGTH,
  );

  const wsReconnectInitialMs = parsePositiveInt(
    import.meta.env.VITE_WS_RECONNECT_INITIAL_MS,
    DEFAULT_WS_RECONNECT_INITIAL_MS,
    100,
    30_000,
  );

  const wsReconnectMaxMs = Math.max(
    wsReconnectInitialMs,
    parsePositiveInt(
      import.meta.env.VITE_WS_RECONNECT_MAX_MS,
      DEFAULT_WS_RECONNECT_MAX_MS,
      500,
      120_000,
    ),
  );

  const rawWsUrl = import.meta.env.VITE_WS_URL;
  const wsUrl =
    typeof rawWsUrl === 'string' && rawWsUrl.trim().length > 0 ? rawWsUrl.trim() : undefined;

  return {
    apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '/api',
    wsPath: import.meta.env.VITE_WS_PATH || DEFAULT_WS_PATH,
    ...(wsUrl ? { wsUrl } : {}),
    wsReconnectInitialMs,
    wsReconnectMaxMs,
    authPasswordMinLength,
  };
}
