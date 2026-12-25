export function calculateFormattedStrikeRate(runs: number, ballsFaced: number): string {
  if (ballsFaced <= 0) {
    return '0.00';
  }
  return ((runs / ballsFaced) * 100).toFixed(2);
}

export function calculateFormattedEconomy(
  runsConceded: number,
  legalBalls: number,
  ballsPerOver = 6,
): string {
  if (legalBalls <= 0) {
    return '—';
  }
  const oversEquivalent = legalBalls / ballsPerOver;
  return (runsConceded / oversEquivalent).toFixed(2);
}

export function formatOversDisplay(legalBalls: number, ballsPerOver = 6): string {
  const safeBalls = Math.max(0, legalBalls);
  return `${Math.floor(safeBalls / ballsPerOver)}.${safeBalls % ballsPerOver}`;
}

export function formatMatchPhaseLabel(phase: string | null | undefined): string {
  switch (phase) {
    case 'POWERPLAY':
      return 'Powerplay';
    case 'MIDDLE':
      return 'Middle Overs';
    case 'DEATH':
      return 'Death Overs';
    default:
      return 'Live';
  }
}

export function formatPlayerRoleLabel(role: string): string {
  switch (role) {
    case 'BATTER':
      return 'Batter';
    case 'BOWLER':
      return 'Bowler';
    case 'ALL_ROUNDER':
      return 'All-rounder';
    case 'WICKET_KEEPER':
      return 'Wicketkeeper';
    default:
      return role;
  }
}
