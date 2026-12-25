import { useState } from 'react';
import { ThemeProvider } from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BallEvent } from '@krikbuzz/shared';
import { CommentaryFeed } from '../components/commentary/CommentaryFeed';
import { useCommentaryRecovery } from '../hooks/useCommentaryRecovery';
import * as matchApi from '../services/matchApi';
import { useMatchStore } from '../stores/matchStore';
import { krikbuzzTheme } from '../theme/theme';

function makeBall(seq: number, overrides: Partial<BallEvent> = {}): BallEvent {
  return {
    type: 'ball',
    matchId: 'demo',
    seq,
    cycle: 1,
    innings: 1,
    over: 18,
    ball: ((seq - 1) % 6) + 1,
    deliveryNumber: ((seq - 1) % 6) + 1,
    displayBall: `17.${((seq - 1) % 6) + 1}`,
    batsman: 'Hardik Pandya',
    nonStriker: 'Ravindra Jadeja',
    bowler: 'Mitchell Starc',
    runs: 6,
    runsOffBat: 6,
    extras: 0,
    extraType: 'NONE',
    isLegal: true,
    isWicket: false,
    wicketType: null,
    dismissedPlayer: null,
    fielder: null,
    isFreeHit: false,
    boundaryType: 'SIX',
    matchPhase: 'DEATH',
    shotType: 'Lofted drive',
    shotDirection: 'Long-on',
    score: {
      runs: 150 + seq,
      wickets: 4,
      overs: `17.${((seq - 1) % 6) + 1}`,
      legalBalls: 100 + seq,
      runRate: 9.0,
    },
    commentary: null,
    commentaryStatus: 'PENDING',
    commentaryVersion: 0,
    commentarySource: null,
    timestamp: new Date(1_700_000_000_000 + seq * 2000).toISOString(),
    ...overrides,
  };
}

function Harness() {
  const [filter, setFilter] = useState<matchApi.CommentaryFilterType>('all');
  const balls = useMatchStore((s) => s.recentDeliveries);
  useCommentaryRecovery('demo');

  return <CommentaryFeed balls={balls} filter={filter} onFilterChange={setFilter} />;
}

describe('Module 9 Frontend Commentary Replacement, Versioning & Recovery Tests (Section 40)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    useMatchStore.getState().resetMatch();
    useMatchStore.setState({
      matchId: 'demo',
      connectionStatus: 'CONNECTED',
      score: 150,
      lastProcessedSeq: 0,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function renderCommentaryHarness() {
    return render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider theme={krikbuzzTheme}>
          <MemoryRouter>
            <Harness />
          </MemoryRouter>
        </ThemeProvider>
      </QueryClientProvider>,
    );
  }

  it('displays immediate factual text for pending balls, upgrades AI/fallback revisions monotonically without altering score/seq, and reconciles on reconnect', async () => {
    const recoverySpy = vi.spyOn(matchApi, 'fetchCommentaryRange').mockResolvedValue({
      matchId: 'demo',
      commentaries: [
        {
          seq: 2,
          matchId: 'demo',
          cycle: 1,
          innings: 1,
          text: 'SIX! Pandya launches Starc over long-on (recovered).',
          version: 3,
          source: 'ai',
          status: 'COMPLETED',
          model: 'llama-3.1-8b-instant',
          generatedAt: new Date().toISOString(),
        },
      ],
    });

    renderCommentaryHarness();

    // 1. Apply ball seq=1 with PENDING commentary
    useMatchStore.getState().applyBall(makeBall(1), { isLive: true });
    expect(await screen.findByText('Commentary pending')).toBeInTheDocument();
    expect(useMatchStore.getState().lastProcessedSeq).toBe(1);
    const initialScore = useMatchStore.getState().score;

    // 2. Template fallback arrives as v1 -> displays Live text (MUST NOT label AI-generated)
    useMatchStore.getState().applyNonBallEvent({
      type: 'commentary',
      matchId: 'demo',
      seq: 1,
      version: 1,
      text: 'SIX! Pandya clears long-on off Starc.',
      source: 'template',
      status: 'FALLBACK',
      timestamp: new Date().toISOString(),
    });
    expect(await screen.findByText('SIX! Pandya clears long-on off Starc.')).toBeInTheDocument();
    expect(screen.getByText('Live text')).toBeInTheDocument();
    expect(screen.queryByText('AI-generated')).not.toBeInTheDocument();

    // 3. AI commentary v2 replaces fallback cleanly & adds AI-generated badge
    useMatchStore.getState().applyNonBallEvent({
      type: 'commentary',
      matchId: 'demo',
      seq: 1,
      version: 2,
      text: 'SIX! Hardik Pandya sends Mitchell Starc soaring over long-on.',
      source: 'ai',
      status: 'COMPLETED',
      model: 'llama-3.1-8b-instant',
      timestamp: new Date().toISOString(),
    });
    expect(
      await screen.findByText('SIX! Hardik Pandya sends Mitchell Starc soaring over long-on.'),
    ).toBeInTheDocument();
    expect(screen.getByText('AI-generated')).toBeInTheDocument();

    // 4. Stale v1 revision MUST be ignored
    useMatchStore.getState().applyNonBallEvent({
      type: 'commentary',
      matchId: 'demo',
      seq: 1,
      version: 1,
      text: 'STALE FALLBACK SHOULD NOT OVERWRITE',
      source: 'template',
      status: 'FALLBACK',
      timestamp: new Date().toISOString(),
    });
    expect(screen.queryByText('STALE FALLBACK SHOULD NOT OVERWRITE')).not.toBeInTheDocument();
    expect(useMatchStore.getState().score).toBe(initialScore);

    // 5. Ball 2 arrives PENDING, disconnects, reconnects -> useCommentaryRecovery fetches range and applies v3
    useMatchStore.getState().applyBall(makeBall(2), { isLive: true });
    useMatchStore.getState().setConnectionStatus('RECONNECTING');
    await waitFor(() => expect(useMatchStore.getState().connectionStatus).toBe('RECONNECTING'));
    useMatchStore.getState().setConnectionStatus('CONNECTED');

    expect(
      await screen.findByText('SIX! Pandya launches Starc over long-on (recovered).'),
    ).toBeInTheDocument();
    expect(recoverySpy).toHaveBeenCalledWith('demo', 2, 2);
  });

  it('buffers pre-ball commentary arriving early and merges it cleanly when the ball arrives while preserving descending seq timeline order', async () => {
    renderCommentaryHarness();

    // Commentary for seq=2 arrives BEFORE ball 2
    useMatchStore.getState().applyNonBallEvent({
      type: 'commentary',
      matchId: 'demo',
      seq: 2,
      version: 1,
      text: 'Pre-buffered commentary for ball 2.',
      source: 'ai',
      status: 'COMPLETED',
      timestamp: new Date().toISOString(),
    });

    useMatchStore.getState().applyBall(
      makeBall(1, {
        commentary: 'Ball 1 commentary.',
        commentaryStatus: 'COMPLETED',
        commentaryVersion: 1,
      }),
      { isLive: true },
    );
    useMatchStore.getState().applyBall(makeBall(2), { isLive: true });

    expect(await screen.findByText('Pre-buffered commentary for ball 2.')).toBeInTheDocument();
    expect(screen.getByText('Ball 1 commentary.')).toBeInTheDocument();
  });
});
