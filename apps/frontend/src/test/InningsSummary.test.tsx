import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { InningsSummaryDto } from '@krikbuzz/shared';
import { InningsSummaryCard } from '../components/summary/InningsSummaryCard';
import { SummaryLoadingState } from '../components/summary/SummaryLoadingState';
import { buildInningsSummaryKey, useMatchStore } from '../stores/matchStore';

function makeSummary(overrides: Partial<InningsSummaryDto> = {}): InningsSummaryDto {
  return {
    matchId: 'demo',
    cycle: 2,
    innings: 1,
    inningsId: 'inn-2-1',
    team: 'India',
    score: { runs: 194, wickets: 4, overs: '20.0' },
    summary: 'India posted 194/4 in 20.0 overs, setting Australia a target of 195 runs.',
    highlights: [
      'Virat Kohli top-scored with 78 runs off 42 balls.',
      'Mitchell Starc took 2 wickets for 34 runs.',
      'Over 18 produced 21 runs as the innings accelerated.',
    ],
    source: 'ai',
    status: 'COMPLETED',
    version: 1,
    sourceSeq: 240,
    model: 'llama-3.1-8b-instant',
    generatedAt: '2026-12-23T12:00:00.000Z',
    ...overrides,
  };
}

describe('Module 11 Frontend Innings Summary UI & Store Tests', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders InningsSummaryCard with AI attribution badge and strictly 3 factual highlights', () => {
    render(<InningsSummaryCard summary={makeSummary()} />);

    expect(screen.getByText('Innings Summary · Inn 1')).toBeInTheDocument();
    expect(screen.getByText('AI-generated')).toBeInTheDocument();
    expect(
      screen.getByText('India posted 194/4 in 20.0 overs, setting Australia a target of 195 runs.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Virat Kohli top-scored with 78 runs off 42 balls.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Mitchell Starc took 2 wickets for 34 runs.')).toBeInTheDocument();
    expect(
      screen.getByText('Over 18 produced 21 runs as the innings accelerated.'),
    ).toBeInTheDocument();
  });

  it('renders fallback attribution badge clearly when generated from deterministic template', () => {
    render(
      <InningsSummaryCard
        summary={makeSummary({
          source: 'template',
          status: 'FALLBACK',
          model: null,
        })}
      />,
    );

    expect(screen.getByText('Match summary (fallback)')).toBeInTheDocument();
  });

  it('renders accessible loading state while background summary job runs', () => {
    render(<SummaryLoadingState label="Generating 1st innings summary..." />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByText('Generating 1st innings summary...')).toBeInTheDocument();
  });

  it('applies WebSocket summary updates monotonically into matchStore without overwriting higher versions or downgrading AI to template', () => {
    useMatchStore.setState({
      matchId: 'demo',
      summariesByKey: {},
    });

    const key = buildInningsSummaryKey(2, 1);

    // 1. Apply template fallback v1
    useMatchStore.getState().applyNonBallEvent({
      type: 'summary',
      matchId: 'demo',
      cycle: 2,
      innings: 1,
      inningsId: 'inn-2-1',
      version: 1,
      team: 'India',
      score: { runs: 194, wickets: 4, overs: '20.0' },
      summary: 'Template summary text.',
      highlights: ['A', 'B', 'C'],
      source: 'template',
      status: 'FALLBACK',
      timestamp: new Date().toISOString(),
    });
    expect(useMatchStore.getState().summariesByKey[key]?.source).toBe('template');

    // 2. Upgrade to AI v2
    useMatchStore.getState().applyNonBallEvent({
      type: 'summary',
      matchId: 'demo',
      cycle: 2,
      innings: 1,
      inningsId: 'inn-2-1',
      version: 2,
      team: 'India',
      score: { runs: 194, wickets: 4, overs: '20.0' },
      summary: 'AI upgraded summary text.',
      highlights: ['X', 'Y', 'Z'],
      source: 'ai',
      status: 'COMPLETED',
      model: 'llama-3.1-8b-instant',
      timestamp: new Date().toISOString(),
    });
    expect(useMatchStore.getState().summariesByKey[key]?.source).toBe('ai');
    expect(useMatchStore.getState().summariesByKey[key]?.version).toBe(2);

    // 3. Stale v1 template must be ignored
    useMatchStore.getState().applyNonBallEvent({
      type: 'summary',
      matchId: 'demo',
      cycle: 2,
      innings: 1,
      inningsId: 'inn-2-1',
      version: 1,
      team: 'India',
      summary: 'Stale downgrade attempt.',
      highlights: ['1', '2', '3'],
      source: 'template',
      status: 'FALLBACK',
      timestamp: new Date().toISOString(),
    });
    expect(useMatchStore.getState().summariesByKey[key]?.summary).toBe('AI upgraded summary text.');
  });
});
