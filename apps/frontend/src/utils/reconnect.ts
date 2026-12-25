import { getFrontendEnv } from './env';

export interface BuildWsUrlOptions {
  wsUrl?: string;
  wsPath?: string;
  location?: Pick<Location, 'protocol' | 'host'>;
}

export function buildMatchWebSocketUrl(
  matchId: string,
  since: number,
  options: BuildWsUrlOptions = {},
): string {
  const env = getFrontendEnv();
  const safeSince = Number.isSafeInteger(since) && since >= 0 ? since : 0;
  const configuredUrl = options.wsUrl ?? env.wsUrl;
  const wsPath = options.wsPath ?? env.wsPath;

  let baseUrl: string;
  if (configuredUrl) {
    if (configuredUrl.startsWith('ws://') || configuredUrl.startsWith('wss://')) {
      baseUrl = configuredUrl;
    } else if (configuredUrl.startsWith('https://')) {
      baseUrl = `wss://${configuredUrl.slice('https://'.length)}`;
    } else if (configuredUrl.startsWith('http://')) {
      baseUrl = `ws://${configuredUrl.slice('http://'.length)}`;
    } else {
      baseUrl = configuredUrl;
    }
  } else {
    const loc = options.location ?? (typeof window !== 'undefined' ? window.location : undefined);
    const protocol = loc?.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = loc?.host ?? '';
    const normalizedPath = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
    baseUrl = host ? `${protocol}//${host}${normalizedPath}` : normalizedPath;
  }

  const separator = baseUrl.includes('?') ? '&' : '?';
  const params = new URLSearchParams({
    matchId,
    since: String(safeSince),
  });

  return `${baseUrl}${separator}${params.toString()}`;
}

export function computeReconnectDelayMs(
  attempt: number,
  initialMs = 500,
  maxMs = 15_000,
  randomFn: () => number = Math.random,
): number {
  const safeAttempt = Math.max(0, Math.min(attempt, 20));
  const exponential = Math.min(maxMs, initialMs * 2 ** safeAttempt);
  // Bounded +0% to +25% randomized jitter prevents reconnect storms.
  const jitter = Math.floor(exponential * 0.25 * Math.max(0, Math.min(1, randomFn())));
  return Math.min(maxMs, exponential + jitter);
}
