export const DESIGN_TOKENS = {
  colors: {
    bgDefault: '#060E1B',
    bgNavigation: '#081222',
    bgPaper: '#0B1629',
    bgElevated: '#112036',
    bgHover: '#172A45',
    borderDefault: '#1E314A',
    borderSubtle: '#16253B',
    primaryMain: '#22C55E',
    primaryLight: '#4ADE80',
    primaryDark: '#16A34A',
    secondaryMain: '#38BDF8',
    textPrimary: '#F8FAFC',
    textSecondary: '#94A3B8',
    textMuted: '#7B8FA8',
    success: '#22C55E',
    warning: '#F59E0B',
    error: '#EF4444',
    boundaryFour: '#2563EB',
    boundarySix: '#9333EA',
    wicket: '#EF4444',
    extras: '#F59E0B',
    dotBall: '#475569',
  },
  spacingUnit: 8,
  radii: {
    card: 8,
    cardCompact: 6,
    control: 6,
    pill: 6,
  },
  motion: {
    fastMs: 160,
    normalMs: 260,
    highlightMs: 420,
  },
  zIndex: {
    header: 1100,
    bottomNav: 1100,
    floatingPill: 1050,
    skipLink: 1400,
  },
  fonts: {
    ui: "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    score: "'Barlow Condensed', 'Roboto Condensed', 'Arial Narrow', 'Inter', sans-serif",
  },
} as const;

/**
 * Ensures database-configured team primary colors maintain readable contrast on `#101E30` dark cards.
 */
export function resolveAccessibleTeamColor(
  rawHex: string | null | undefined,
  fallback = '#38BDF8',
): string {
  if (!rawHex || !/^#[0-9a-fA-F]{6}$/.test(rawHex.trim())) {
    return fallback;
  }

  const clean = rawHex.trim();
  const r = Number.parseInt(clean.slice(1, 3), 16);
  const g = Number.parseInt(clean.slice(3, 5), 16);
  const b = Number.parseInt(clean.slice(5, 7), 16);
  // Relative luminance heuristic so deep navy/black primaries get lifted visibly for text/borders
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (luma < 0.32) {
    return `rgb(${Math.min(255, r + 72)}, ${Math.min(255, g + 88)}, ${Math.min(255, b + 110)})`;
  }
  return clean;
}
