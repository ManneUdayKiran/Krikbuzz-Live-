import net from 'node:net';
import { DEFAULT_TRUSTED_PUSH_HOSTS } from '@krikbuzz/shared';

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b] = parts as [number, number, number, number];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::' || normalized === '::1') return true;
  if (
    normalized.startsWith('fe80:') ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd')
  ) {
    return true;
  }
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice('::ffff:'.length);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIpv4(mapped);
    }
  }
  return false;
}

function parseExtraTrustedHosts(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter((h) => h.length > 0);
}

export function isTrustedPushHost(hostname: string, extraTrustedHostsRaw?: string): boolean {
  const host = hostname.toLowerCase();

  for (const allowed of DEFAULT_TRUSTED_PUSH_HOSTS) {
    if (host === allowed || host.endsWith(`.${allowed}`)) {
      return true;
    }
  }

  // Known platform wildcard push subdomains
  if (host.endsWith('.push.apple.com') || host.endsWith('.notify.windows.com')) {
    return true;
  }

  for (const extra of parseExtraTrustedHosts(extraTrustedHostsRaw)) {
    if (extra.startsWith('*.')) {
      const suffix = extra.slice(1);
      if (host.endsWith(suffix)) return true;
    } else if (host === extra) {
      return true;
    }
  }

  return false;
}

export function validatePushEndpointUrl(
  endpoint: string,
  extraTrustedHostsRaw?: string,
): { valid: true; url: URL } | { valid: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    return { valid: false, reason: 'Malformed push subscription endpoint URL' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Push subscription endpoint must use HTTPS' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Push endpoint URL must not embed credentials' };
  }

  if (parsed.port && parsed.port !== '443') {
    return { valid: false, reason: 'Push endpoint must use standard HTTPS port 443' };
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    return { valid: false, reason: 'Internal or loopback push endpoints are not permitted' };
  }

  if (net.isIPv4(hostname) && isPrivateOrReservedIpv4(hostname)) {
    return { valid: false, reason: 'Private or loopback IPv4 push endpoints are not permitted' };
  }

  if (net.isIPv6(hostname) && isPrivateOrReservedIpv6(hostname)) {
    return { valid: false, reason: 'Private or loopback IPv6 push endpoints are not permitted' };
  }

  if (!isTrustedPushHost(hostname, extraTrustedHostsRaw)) {
    return {
      valid: false,
      reason: `Push endpoint host "${hostname}" is not in the trusted Web Push provider allowlist`,
    };
  }

  return { valid: true, url: parsed };
}

export function validatePushKeyBytes(keys: {
  p256dh: string;
  auth: string;
}): { valid: true } | { valid: false; reason: string } {
  try {
    const p256dhBytes = Buffer.from(keys.p256dh, 'base64url');
    const authBytes = Buffer.from(keys.auth, 'base64url');
    if (p256dhBytes.length < 32 || p256dhBytes.length > 100) {
      return { valid: false, reason: 'Invalid p256dh cryptographic key length' };
    }
    if (authBytes.length < 12 || authBytes.length > 32) {
      return { valid: false, reason: 'Invalid auth secret length' };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: 'Invalid base64url subscription key encoding' };
  }
}

export function maskPushEndpoint(endpoint: string): string {
  try {
    const u = new URL(endpoint);
    const tail = endpoint.slice(-6);
    return `${u.origin}/...${tail}`;
  } catch {
    return 'https://push-endpoint/...';
  }
}
