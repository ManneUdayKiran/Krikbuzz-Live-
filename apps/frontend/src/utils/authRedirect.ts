export function getSafeRedirectPath(target: unknown, fallback = '/'): string {
  if (typeof target !== 'string') {
    return fallback;
  }

  const trimmed = target.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    trimmed.includes('://') ||
    trimmed.startsWith('/login') ||
    trimmed.startsWith('/signup')
  ) {
    return fallback;
  }

  return trimmed;
}
