import { useState } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { BallEvent } from '@krikbuzz/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExtrasBreakdown } from '../components/analytics/ExtrasBreakdown';
import { FallOfWickets } from '../components/analytics/FallOfWickets';
import { PartnershipCard } from '../components/analytics/PartnershipCard';
import { BattingScorecard } from '../components/batting/BattingScorecard';
import { CurrentBatters } from '../components/batting/CurrentBatters';
import { CurrentBowler } from '../components/bowling/CurrentBowler';
import { CommentaryFeed } from '../components/commentary/CommentaryFeed';
import {
  CommentarySkeleton,
  ScoreboardSkeleton,
  TableCardSkeleton,
} from '../components/common/LoadingSkeleton';
import { AppHeader } from '../components/layout/AppHeader';
import { DeliveryBadge } from '../components/scoreboard/DeliveryBadge';
import { LastSixBalls } from '../components/scoreboard/LastSixBalls';
import { LiveScoreboard } from '../components/scoreboard/LiveScoreboard';
import type {
  CommentaryFilterType,
  MatchAnalyticsInnings,
  MatchSnapshotResponse,
} from '../services/matchApi';
import * as healthService from '../services/healthService';
import { useMatchStore } from '../stores/matchStore';
import { krikbuzzTheme } from '../theme/theme';
import {
  transformManhattanSeries,
  transformWormComparisonSeries,
} from '../utils/chartTransformers';
import { formatFactualDeliveryText } from '../utils/deliveryPresentation';

function withProviders(ui: React.ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <ThemeProvider theme={krikbuzzTheme}>
      <CssBaseline />
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>{ui}</MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

function makeBall(seq: number, overrides: Partial<BallEvent> = {}): BallEvent {
  return {
    type: 'ball',
    matchId: 'demo',
    seq,
    cycle: 1,
    innings: 1,
    over: 5,
    ball: 2,
    deliveryNumber: 2,
    displayBall: '4.2',
    batsman: 'Virat Kohli',
    nonStriker: 'Hardik Pandya',
    bowler: 'Mitchell Starc',
    runs: 1,
    runsOffBat: 1,
    extras: 0,
    extraType: 'NONE',
    isLegal: true,
    isWicket: false,
    wicketType: null,
    dismissedPlayer: null,
    fielder: null,
    isFreeHit: false,
    boundaryType: null,
    matchPhase: 'POWERPLAY',
    shotType: 'DRIVE',
    shotDirection: 'OFF',
    score: { runs: 45, wickets: 1, overs: '4.2', legalBalls: 26, runRate: 10.38 },
    commentary: null,
    commentaryStatus: 'PENDING',
    timestamp: new Date().toISOString(),
    ...overrides,
  };
}

function makeSnapshot(overrides: Partial<MatchSnapshotResponse> = {}): MatchSnapshotResponse {
  return {
    id: 'demo',
    title: 'India vs Australia',
    format: 'T20',
    isDemo: true,
    oversPerInnings: 20,
    ballsPerOver: 6,
    status: 'live',
    cycle: 1,
    innings: 1,
    currentSeq: 26,
    battingTeam: { id: 'ind', name: 'India', shortName: 'IND', primaryColor: '#1D4ED8' },
    bowlingTeam: { id: 'aus', name: 'Australia', shortName: 'AUS', primaryColor: '#EAB308' },
    firstInningsSummary: null,
    score: { runs: 45, wickets: 1, legalBalls: 26, overs: '4.2', runRate: 10.38 },
    target: null,
    remainingRuns: null,
    remainingBalls: 94,
    requiredRunRate: null,
    matchPhase: 'POWERPLAY',
    striker: { id: 'vk', name: 'Virat Kohli', shortName: 'V Kohli' },
    nonStriker: { id: 'hp', name: 'Hardik Pandya', shortName: 'H Pandya' },
    bowler: { id: 'ms', name: 'Mitchell Starc', shortName: 'M Starc' },
    strikerStats: {
      playerId: 'vk',
      name: 'Virat Kohli',
      shortName: 'V Kohli',
      runs: 28,
      ballsFaced: 16,
      fours: 4,
      sixes: 1,
      strikeRate: 175.0,
      isStriker: true,
    },
    nonStrikerStats: {
      playerId: 'hp',
      name: 'Hardik Pandya',
      shortName: 'H Pandya',
      runs: 12,
      ballsFaced: 8,
      fours: 1,
      sixes: 1,
      strikeRate: 150.0,
      isStriker: false,
    },
    bowlerStats: {
      playerId: 'ms',
      name: 'Mitchell Starc',
      shortName: 'M Starc',
      overs: '2.2',
      legalBalls: 14,
      maidens: 0,
      runsConceded: 24,
      wickets: 1,
      economy: 10.29,
      wides: 1,
      noBalls: 0,
    },
    partnership: {
      batter1Name: 'Virat Kohli',
      batter1Runs: 20,
      batter2Name: 'Hardik Pandya',
      batter2Runs: 12,
      runs: 34,
      legalBalls: 18,
      extras: 2,
    },
    freeHitPending: false,
    currentOver: {
      id: 'ov5',
      overNumber: 5,
      status: 'IN_PROGRESS',
      runs: 8,
      wickets: 0,
      legalBalls: 2,
      totalDeliveries: 2,
    },
    currentOverDeliveries: [
      makeBall(25, { runs: 4, runsOffBat: 4, boundaryType: 'FOUR', displayBall: '4.1' }),
      makeBall(26, { runs: 4, runsOffBat: 0, extraType: 'BYE', extras: 4, displayBall: '4.2' }),
    ],
    recentBalls: [makeBall(25), makeBall(26)],
    latestCompletedCycle: null,
    ...overrides,
  };
}

describe('Module 6 Dashboard, Scoreboard, Scorecard, Commentary & Analytics Tests (Section 40)', () => {
  afterEach(() => {
    cleanup();
    useMatchStore.getState().resetMatch();
    vi.restoreAllMocks();
  });

  it('renders AppHeader navigation links and preserves match branding', () => {
    vi.spyOn(healthService, 'fetchBackendHealth').mockResolvedValue({ status: 'ok' });
    withProviders(<AppHeader />);

    expect(screen.getAllByText('Krikbuzz Live').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Live Match' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Scorecard' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Commentary' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Stats' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Leaderboard' })).toBeInTheDocument();
  });

  it('renders 1st innings scoreboard cleanly without fake chase targets, then updates cleanly for 2nd innings chase', () => {
    useMatchStore.getState().initializeSnapshot(makeSnapshot());
    const { rerender } = withProviders(<LiveScoreboard matchId="demo" />);

    expect(screen.getByText(/India vs Australia/i)).toBeInTheDocument();
    expect(screen.getByText('(4.2 ov)')).toBeInTheDocument();
    expect(screen.getByText('10.38')).toBeInTheDocument();
    expect(screen.queryByText(/TARGET/i)).not.toBeInTheDocument();

    // Switch to 2nd innings chase
    useMatchStore.getState().initializeSnapshot(
      makeSnapshot({
        currentSeq: 150,
        innings: 2,
        target: 179,
        remainingRuns: 23,
        remainingBalls: 16,
        requiredRunRate: 8.63,
        score: { runs: 156, wickets: 4, legalBalls: 104, overs: '17.2', runRate: 9.0 },
        firstInningsSummary: {
          teamId: 'aus',
          teamName: 'Australia',
          teamShortName: 'AUS',
          primaryColor: '#EAB308',
          runs: 178,
          wickets: 6,
          overs: '20.0',
          legalBalls: 120,
        },
      }),
    );

    rerender(
      <ThemeProvider theme={krikbuzzTheme}>
        <CssBaseline />
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter>
            <LiveScoreboard matchId="demo" />
          </MemoryRouter>
        </QueryClientProvider>
      </ThemeProvider>,
    );

    expect(screen.getByText('TARGET 179')).toBeInTheDocument();
    expect(screen.getByText(/need 23 runs from 16 balls/i)).toBeInTheDocument();
    expect(screen.getByText('8.63')).toBeInTheDocument();
  });

  it('renders DeliveryBadge outcomes accurately (wides, no-balls, Nb+4, 1+W wicket, 4 byes vs boundary FOUR, and free hit banner)', () => {
    const balls = [
      makeBall(1, { extraType: 'WIDE', runs: 1, runsOffBat: 0, extras: 1, isLegal: false }),
      makeBall(2, { extraType: 'NO_BALL', runs: 5, runsOffBat: 4, extras: 1, isLegal: false }),
      makeBall(3, {
        isWicket: true,
        wicketType: 'RUN_OUT',
        completedRunningRuns: 1,
        runs: 1,
      } as unknown as Partial<BallEvent>),
      makeBall(4, { extraType: 'BYE', runs: 4, runsOffBat: 0, extras: 4 }),
      makeBall(5, { runs: 4, runsOffBat: 4, boundaryType: 'FOUR' }),
      makeBall(6, { runs: 6, runsOffBat: 6, boundaryType: 'SIX' }),
    ];

    withProviders(
      <LastSixBalls
        recentDeliveries={balls}
        currentOverDeliveries={balls}
        currentOverNumber={5}
        freeHitPending={true}
      />,
    );

    expect(screen.getByText('FREE HIT ACTIVE')).toBeInTheDocument();
    expect(screen.getAllByText('Wd').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Nb+4').length).toBeGreaterThan(0);
    expect(screen.getAllByText('4B').length).toBeGreaterThan(0);
    expect(screen.getAllByText('4').length).toBeGreaterThan(0);
    expect(screen.getAllByText('6').length).toBeGreaterThan(0);

    render(
      <DeliveryBadge
        delivery={{
          runs: 1,
          runsOffBat: 1,
          extraType: 'NONE',
          isLegal: true,
          isWicket: true,
          wicketType: 'RUN_OUT',
          boundaryType: null,
          completedRunningRuns: 1,
        }}
      />,
    );
    expect(screen.getAllByText('1+W').length).toBeGreaterThan(0);
  });

  it('renders CurrentBatters, CurrentBowler, PartnershipCard, FallOfWickets empty & ExtrasBreakdown zero states', () => {
    const snap = makeSnapshot();
    withProviders(
      <>
        <CurrentBatters
          striker={snap.striker}
          nonStriker={snap.nonStriker}
          strikerStats={snap.strikerStats ?? null}
          nonStrikerStats={snap.nonStrikerStats ?? null}
        />
        <CurrentBowler bowler={snap.bowler} bowlerStats={snap.bowlerStats ?? null} />
        <PartnershipCard
          partnership={{
            batter1Name: 'Virat Kohli',
            batter1Runs: 20,
            batter2Name: 'Hardik Pandya',
            batter2Runs: 12,
            runs: 34,
            balls: 18,
            extras: 2,
          }}
        />
        <FallOfWickets fallOfWickets={[]} />
        <ExtrasBreakdown extras={{ wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 }} />
      </>,
    );

    expect(screen.getAllByText(/Virat Kohli/).length).toBeGreaterThan(0);
    expect(screen.getByTestId('cricket-bat-symbol')).toBeInTheDocument();
    expect(screen.getByText('175.00')).toBeInTheDocument();
    expect(screen.getByText('Mitchell Starc')).toBeInTheDocument();
    expect(screen.getByTestId('cricket-ball-symbol')).toBeInTheDocument();
    expect(screen.getByText('10.29')).toBeInTheDocument();
    expect(screen.getByText('34 runs (18b)')).toBeInTheDocument();
    expect(screen.getByText('No wickets fallen')).toBeInTheDocument();
    expect(screen.getByText('No extras recorded')).toBeInTheDocument();
  });

  it('renders factual fallback vs stored commentary, updates without duplicate seq rows, and filters accurately', async () => {
    const user = userEvent.setup();
    const b1 = makeBall(101, { runs: 6, runsOffBat: 6, boundaryType: 'SIX', commentary: null });
    expect(formatFactualDeliveryText(b1)).toContain('SIX');

    const b2 = makeBall(102, {
      runs: 0,
      runsOffBat: 0,
      isWicket: true,
      wicketType: 'CAUGHT',
      commentary: 'Edged cleanly to first slip!',
    });

    function CommentaryHarness() {
      const [filter, setFilter] = useState<CommentaryFilterType>('all');
      return <CommentaryFeed balls={[b1, b2]} filter={filter} onFilterChange={setFilter} />;
    }

    withProviders(<CommentaryHarness />);
    expect(screen.getByText('Edged cleanly to first slip!')).toBeInTheDocument();

    // Filter to Wickets only -> hides the SIX and leaves the wicket
    await user.click(screen.getByRole('button', { name: 'Wickets' }));
    expect(screen.getByText('Edged cleanly to first slip!')).toBeInTheDocument();
    expect(screen.queryByText(/— SIX\./)).not.toBeInTheDocument();

    // Updating existing commentary via non-ball commentary event does not add rows
    const store = useMatchStore.getState();
    store.initializeSnapshot(makeSnapshot({ currentSeq: 102, recentBalls: [b1, b2] }));
    store.applyNonBallEvent({
      type: 'commentary',
      matchId: 'demo',
      seq: 101,
      text: 'Launched high into the stands!',
      timestamp: new Date().toISOString(),
    });
    expect(useMatchStore.getState().recentDeliveries.filter((d) => d.seq === 101)).toHaveLength(1);
    expect(useMatchStore.getState().recentDeliveries.find((d) => d.seq === 101)?.commentary).toBe(
      'Launched high into the stands!',
    );
  });

  it('transforms Manhattan and Worm chart data without extrapolating unplayed overs and keeps replay vs live celebrations separate', () => {
    const analyticsInnings: MatchAnalyticsInnings[] = [
      {
        inningsNumber: 1,
        status: 'COMPLETED',
        teamId: 'aus',
        teamName: 'Australia',
        teamShortName: 'AUS',
        primaryColor: '#EAB308',
        totalRuns: 18,
        wickets: 1,
        legalBalls: 12,
        overs: '2.0',
        extras: { wides: 1, noBalls: 0, byes: 0, legByes: 0, total: 1 },
        manhattan: [
          {
            overNumber: 1,
            status: 'COMPLETED',
            runs: 8,
            wickets: 0,
            cumulativeRuns: 8,
            cumulativeWickets: 0,
            bowlerName: 'Bumrah',
            bowlerShortName: 'J Bumrah',
            legalBalls: 6,
          },
          {
            overNumber: 2,
            status: 'COMPLETED',
            runs: 10,
            wickets: 1,
            cumulativeRuns: 18,
            cumulativeWickets: 1,
            bowlerName: 'Arshdeep',
            bowlerShortName: 'A Singh',
            legalBalls: 6,
          },
        ],
        worm: [
          { overNumber: 0, label: '0', runs: 0, wickets: 0, isPartial: false },
          { overNumber: 1, label: '1', runs: 8, wickets: 0, isPartial: false },
          { overNumber: 2, label: '2', runs: 18, wickets: 1, isPartial: false },
        ],
        scoringDistribution: [],
      },
    ];

    const manhattan = transformManhattanSeries(analyticsInnings, 'both');
    expect(manhattan).toHaveLength(2);
    expect(manhattan[1]?.innings1Runs).toBe(10);

    const worm = transformWormComparisonSeries(analyticsInnings);
    expect(worm.map((w) => w.innings1Score)).toEqual([0, 8, 18]);

    // Replay delivery via completeRecovery must NOT set latestLiveSeq
    const store = useMatchStore.getState();
    store.initializeSnapshot(makeSnapshot({ currentSeq: 10, recentBalls: [] }));
    store.completeRecovery('demo', [makeBall(11, { runs: 6, runsOffBat: 6, boundaryType: 'SIX' })]);
    expect(useMatchStore.getState().lastProcessedSeq).toBe(11);
    expect(useMatchStore.getState().latestLiveSeq).toBe(0);

    // Loading skeletons and batting empty state render cleanly
    withProviders(
      <>
        <ScoreboardSkeleton />
        <TableCardSkeleton rows={2} />
        <CommentarySkeleton items={2} />
        <BattingScorecard
          teamName="India"
          batting={[]}
          extras={{ wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 }}
          totalRuns={0}
          wickets={0}
          overs="0.0"
          runRate={0}
        />
      </>,
    );
    expect(screen.getByText('Batting card awaiting first delivery')).toBeInTheDocument();
  });
});
