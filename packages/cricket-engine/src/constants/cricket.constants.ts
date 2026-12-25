export const T20_DEFAULT_OVERS = 20 as const;
export const T20_LEGAL_BALLS_PER_OVER = 6 as const;
export const MAX_WICKETS_PER_INNINGS = 10 as const;
export const MAX_OVERS_PER_BOWLER_T20 = 4 as const;
export const PLAYERS_PER_TEAM = 11 as const;

export const SHOT_TYPES = [
  'Cover drive',
  'Straight drive',
  'Pull',
  'Cut',
  'Sweep',
  'Flick',
  'Lofted drive',
  'Defensive shot',
  'Leave',
  'Miss',
] as const;

export const SHOT_DIRECTIONS = [
  'Cover',
  'Extra cover',
  'Mid-wicket',
  'Deep mid-wicket',
  'Long-on',
  'Long-off',
  'Fine leg',
  'Third man',
  'Point',
  'Straight down the ground',
] as const;
