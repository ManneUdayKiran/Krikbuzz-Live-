import type { MatchAnalyticsInnings } from '../services/matchApi';

export interface ManhattanChartRow {
  overLabel: string;
  overNumber: number;
  innings1Runs: number | null;
  innings1Wickets: number;
  innings1Bowler: string | null;
  innings1Partial: boolean;
  innings2Runs: number | null;
  innings2Wickets: number;
  innings2Bowler: string | null;
  innings2Partial: boolean;
}

export interface WormChartRow {
  overNumber: number;
  label: string;
  innings1Score: number | null;
  innings1Wickets: number;
  innings2Score: number | null;
  innings2Wickets: number;
}

export function transformManhattanSeries(
  innings: MatchAnalyticsInnings[],
  selectedInnings: 'both' | 1 | 2,
): ManhattanChartRow[] {
  const inn1 = innings.find((i) => i.inningsNumber === 1);
  const inn2 = innings.find((i) => i.inningsNumber === 2);

  const byOver = new Map<number, ManhattanChartRow>();

  const ensureOver = (overNumber: number): ManhattanChartRow => {
    let row = byOver.get(overNumber);
    if (!row) {
      row = {
        overLabel: `Ov ${overNumber}`,
        overNumber,
        innings1Runs: null,
        innings1Wickets: 0,
        innings1Bowler: null,
        innings1Partial: false,
        innings2Runs: null,
        innings2Wickets: 0,
        innings2Bowler: null,
        innings2Partial: false,
      };
      byOver.set(overNumber, row);
    }
    return row;
  };

  if (inn1 && (selectedInnings === 'both' || selectedInnings === 1)) {
    for (const o of inn1.manhattan) {
      const row = ensureOver(o.overNumber);
      row.innings1Runs = o.runs;
      row.innings1Wickets = o.wickets;
      row.innings1Bowler = o.bowlerName;
      row.innings1Partial = o.status === 'IN_PROGRESS';
    }
  }

  if (inn2 && (selectedInnings === 'both' || selectedInnings === 2)) {
    for (const o of inn2.manhattan) {
      const row = ensureOver(o.overNumber);
      row.innings2Runs = o.runs;
      row.innings2Wickets = o.wickets;
      row.innings2Bowler = o.bowlerName;
      row.innings2Partial = o.status === 'IN_PROGRESS';
    }
  }

  return Array.from(byOver.values()).sort((a, b) => a.overNumber - b.overNumber);
}

export function transformWormComparisonSeries(innings: MatchAnalyticsInnings[]): WormChartRow[] {
  const inn1 = innings.find((i) => i.inningsNumber === 1);
  const inn2 = innings.find((i) => i.inningsNumber === 2);

  const byOver = new Map<number, WormChartRow>();

  const ensureRow = (overNumber: number, label: string): WormChartRow => {
    let row = byOver.get(overNumber);
    if (!row) {
      row = {
        overNumber,
        label,
        innings1Score: null,
        innings1Wickets: 0,
        innings2Score: null,
        innings2Wickets: 0,
      };
      byOver.set(overNumber, row);
    }
    return row;
  };

  if (inn1) {
    for (const pt of inn1.worm) {
      const row = ensureRow(pt.overNumber, String(pt.overNumber));
      row.innings1Score = pt.runs;
      row.innings1Wickets = pt.wickets;
    }
  }

  if (inn2) {
    for (const pt of inn2.worm) {
      const row = ensureRow(pt.overNumber, String(pt.overNumber));
      row.innings2Score = pt.runs;
      row.innings2Wickets = pt.wickets;
    }
  }

  return Array.from(byOver.values()).sort((a, b) => a.overNumber - b.overNumber);
}
