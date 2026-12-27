import type { CookieOptions, Response } from 'express';
import type { BackendEnv } from '../config/env.js';

export const REFRESH_COOKIE_NAME = 'krikbuzz_rt';
export const REFRESH_COOKIE_PATH = '/api/auth';

export function resolveCookieSecure(env: BackendEnv): boolean {
  if (typeof env.COOKIE_SECURE === 'boolean') {
    return env.COOKIE_SECURE;
  }
  return env.NODE_ENV === 'production';
}

export function getRefreshCookieOptions(env: BackendEnv, maxAgeMs?: number): CookieOptions {
  const options: CookieOptions = {
    httpOnly: true,
    secure: resolveCookieSecure(env),
    sameSite: env.COOKIE_SAME_SITE,
    path: REFRESH_COOKIE_PATH,
  };
  if (typeof maxAgeMs === 'number') {
    options.maxAge = Math.max(0, Math.floor(maxAgeMs));
  }
  return options;
}

export function setRefreshCookie(
  res: Response,
  rawToken: string,
  env: BackendEnv,
  expiresAt: Date,
): void {
  const maxAgeMs = Math.max(0, expiresAt.getTime() - Date.now());
  res.cookie(REFRESH_COOKIE_NAME, rawToken, getRefreshCookieOptions(env, maxAgeMs));
}

export function clearRefreshCookie(res: Response, env: BackendEnv): void {
  const opts = getRefreshCookieOptions(env);
  res.clearCookie(REFRESH_COOKIE_NAME, opts);
}

export function setAuthNoStoreHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
}

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader || cookieHeader.trim().length === 0) {
    return null;
  }

  const pairs = cookieHeader.split(';');
  for (const part of pairs) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = part.slice(0, eqIndex).trim();
    if (key !== name) {
      continue;
    }
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!rawValue) {
      return null;
    }
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }

  return null;
}
