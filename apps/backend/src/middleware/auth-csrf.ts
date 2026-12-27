import type { NextFunction, Request, Response } from 'express';
import { getEnv, type BackendEnv } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export function buildTrustedOrigins(env: BackendEnv = getEnv()): Set<string> {
  const origins = new Set<string>();
  try {
    origins.add(new URL(env.FRONTEND_URL).origin);
  } catch {
    // FRONTEND_URL is validated by env schema
  }

  if (env.TRUSTED_ORIGINS) {
    for (const raw of env.TRUSTED_ORIGINS.split(',')) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      try {
        origins.add(new URL(trimmed).origin);
      } catch {
        // Ignore malformed extra origin entry
      }
    }
  }

  return origins;
}

function extractRequestOrigin(req: Request): string | null {
  const originHeader = req.get('origin');
  if (originHeader && originHeader.trim().length > 0) {
    try {
      return new URL(originHeader.trim()).origin;
    } catch {
      return 'INVALID_ORIGIN';
    }
  }

  const refererHeader = req.get('referer');
  if (refererHeader && refererHeader.trim().length > 0) {
    try {
      return new URL(refererHeader.trim()).origin;
    } catch {
      return 'INVALID_ORIGIN';
    }
  }

  return null;
}

export function verifyTrustedAuthOrigin(req: Request, _res: Response, next: NextFunction): void {
  const secFetchSite = req.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite === 'cross-site') {
    next(new AppError(403, 'CSRF_ORIGIN_DENIED', 'Cross-site authentication request rejected'));
    return;
  }

  const requestOrigin = extractRequestOrigin(req);
  if (requestOrigin === null) {
    // Direct non-browser / server-to-server HTTP requests without Origin or Referer
    next();
    return;
  }

  const trustedOrigins = buildTrustedOrigins();
  if (requestOrigin === 'INVALID_ORIGIN' || !trustedOrigins.has(requestOrigin)) {
    next(
      new AppError(
        403,
        'CSRF_ORIGIN_DENIED',
        'Untrusted origin for cookie-authenticated operation',
      ),
    );
    return;
  }

  next();
}
