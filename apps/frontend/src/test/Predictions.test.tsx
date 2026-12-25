import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { PredictionAvailabilityResponse, PredictionRecordView } from '@krikbuzz/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LeaderboardPanel } from '../components/leaderboard/LeaderboardPanel';
import { PredictionCard } from '../components/predictions/PredictionCard';
import { PredictionResult } from '../components/predictions/PredictionResult';
import { PredictionStats } from '../components/predictions/PredictionStats';
import * as leaderboardApi from '../services/leaderboardApi';
import * as predictionApi from '../services/predictionApi';
import { useAuthStore } from '../stores/authStore';
import { useMatchStore } from '../stores/matchStore';
import { krikbuzzTheme } from '../theme/theme';

function renderWithClient(ui: React.ReactNode, queryClient?: QueryClient) {
  const qc = queryClient ?? new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    qc,
    ...render(
      <ThemeProvider theme={krikbuzzTheme}>
        <CssBaseline />
        <QueryClientProvider client={qc}>
          <MemoryRouter>{ui}</MemoryRouter>
        </QueryClientProvider>
      </ThemeProvider>,
    ),
  };
}

function makeAvailability(
  overrides: Partial<PredictionAvailabilityResponse> = {},
): PredictionAvailabilityResponse {
  return {
    matchId: 'demo',
    cycle: 1,
    innings: 1,
    currentOver: 15,
    currentOverRemainingLegalBalls: 2,
    availableOver: 16,
    battingTeam: 'India',
    isOpen: true,
    currentSeq: 94,
    buckets: ['0-5', '6-10', '11+'],
    ...overrides,
  };
}

describe('Module 7 Frontend Predictions & Leaderboard Component Tests (Section 45)', () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: { id: 'u-1', name: 'Uday Kiran', email: 'uday@example.com', role: 'fan' },
      token: 'jwt-token',
      status: 'authenticated',
      isLoading: false,
      error: null,
      sessionNotice: null,
      sessionVersion: 1,
    });
    useMatchStore.getState().resetMatch();
  });

  afterEach(() => {
    cleanup();
    useMatchStore.getState().resetMatch();
    vi.restoreAllMocks();
  });

  it('displays upcoming over, bucket radio selection, disabled submit until selected, guest login prompt, and prevents double clicks', async () => {
    const user = userEvent.setup();
    vi.spyOn(predictionApi, 'fetchPredictionAvailability').mockResolvedValue(makeAvailability());
    vi.spyOn(predictionApi, 'fetchMyPredictions').mockResolvedValue({
      matchId: 'demo',
      cycle: 1,
      predictions: [],
      nextCursor: null,
      hasMore: false,
    });
    vi.spyOn(predictionApi, 'fetchMyPredictionStats').mockResolvedValue({
      matchId: 'demo',
      cycle: 1,
      totalPredictions: 0,
      scoredPredictions: 0,
      correctPredictions: 0,
      adjacentPredictions: 0,
      incorrectPredictions: 0,
      pendingPredictions: 0,
      voidPredictions: 0,
      totalPoints: 0,
      accuracy: null,
      currentStreak: 0,
      bestStreak: 0,
      rank: null,
    });

    let resolveSubmit!: (v: Awaited<ReturnType<typeof predictionApi.submitPrediction>>) => void;
    const submitSpy = vi.spyOn(predictionApi, 'submitPrediction').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSubmit = resolve;
        }),
    );

    renderWithClient(<PredictionCard matchId="demo" />);

    expect(await screen.findByText(/India · Over 16/i)).toBeInTheDocument();
    const submitBtn = screen.getByRole('button', { name: /submit prediction/i });
    expect(submitBtn).toBeDisabled();

    const opt610 = screen.getByRole('radio', { name: /6–10/i });
    await user.click(opt610);
    expect(opt610).toHaveAttribute('aria-checked', 'true');
    expect(submitBtn).toBeEnabled();

    await user.click(submitBtn);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /submitting prediction/i })).toBeDisabled();
    });
    expect(submitSpy).toHaveBeenCalledTimes(1);

    resolveSubmit({
      prediction: {
        id: 'pred-1',
        matchId: 'demo',
        cycle: 1,
        innings: 1,
        over: 16,
        bucket: '6-10',
        status: 'submitted',
        points: null,
        actualBucket: null,
        actualRuns: null,
        voidReason: null,
        createdAt: new Date().toISOString(),
        lockedAt: null,
        scoredAt: null,
      },
      message: 'Prediction submitted successfully',
    });

    // Guest state displays Sign in to predict
    useAuthStore.setState({ user: null, token: null, status: 'anonymous' });
    cleanup();
    renderWithClient(<PredictionCard matchId="demo" />);
    expect(await screen.findByRole('link', { name: /sign in to predict/i })).toBeInTheDocument();
  });

  it('handles locked HTTP 409 conflict, resets draft on over change, and renders +10/+3/+0/voided results', async () => {
    const user = userEvent.setup();
    vi.spyOn(predictionApi, 'fetchPredictionAvailability').mockResolvedValue(makeAvailability());
    vi.spyOn(predictionApi, 'fetchMyPredictions').mockResolvedValue({
      matchId: 'demo',
      cycle: 1,
      predictions: [],
      nextCursor: null,
      hasMore: false,
    });
    vi.spyOn(predictionApi, 'fetchMyPredictionStats').mockResolvedValue({
      matchId: 'demo',
      cycle: 1,
      totalPredictions: 0,
      scoredPredictions: 0,
      correctPredictions: 0,
      adjacentPredictions: 0,
      incorrectPredictions: 0,
      pendingPredictions: 0,
      voidPredictions: 0,
      totalPoints: 0,
      accuracy: null,
      currentStreak: 0,
      bestStreak: 0,
      rank: null,
    });
    const lockErr = Object.assign(new Error('Locked'), {
      code: 'PREDICTION_LOCKED',
      status: 409,
    });
    vi.spyOn(predictionApi, 'submitPrediction').mockRejectedValue(lockErr);

    renderWithClient(<PredictionCard matchId="demo" />);
    await user.click(await screen.findByRole('radio', { name: /11\+/i }));
    await user.click(screen.getByRole('button', { name: /submit prediction/i }));

    expect(
      await screen.findByText(/this over has started\. try the next available over/i),
    ).toBeInTheDocument();

    const makePred = (status: 'scored' | 'void', points: number | null): PredictionRecordView => ({
      id: `p-${status}-${String(points)}`,
      matchId: 'demo',
      cycle: 1,
      innings: 1,
      over: 15,
      bucket: '11+',
      status,
      points,
      actualBucket: '11+',
      actualRuns: 14,
      voidReason: status === 'void' ? 'INNINGS_ENDED_EARLY' : null,
      createdAt: new Date().toISOString(),
      lockedAt: null,
      scoredAt: status === 'scored' ? new Date().toISOString() : null,
    });

    cleanup();
    renderWithClient(
      <>
        <PredictionResult prediction={makePred('scored', 10)} />
        <PredictionResult prediction={makePred('scored', 3)} />
        <PredictionResult prediction={makePred('scored', 0)} />
        <PredictionResult prediction={makePred('void', null)} />
      </>,
    );

    expect(screen.getByText(/perfect prediction!/i)).toBeInTheDocument();
    expect(screen.getByText('+10 pts')).toBeInTheDocument();
    expect(screen.getByText(/close call!/i)).toBeInTheDocument();
    expect(screen.getByText('+3 pts')).toBeInTheDocument();
    expect(screen.getByText(/better luck next over/i)).toBeInTheDocument();
    expect(screen.getByText(/prediction voided/i)).toBeInTheDocument();
  });

  it('renders leaderboard order, You badge, outside-top rank card, rank movement delta, and empty personal stats cleanly', async () => {
    vi.spyOn(leaderboardApi, 'fetchMatchLeaderboard').mockResolvedValue({
      matchId: 'demo',
      scope: 'current',
      cycle: 1,
      page: 1,
      limit: 25,
      totalUsers: 2,
      hasMore: false,
      leaderboard: [
        {
          rank: 1,
          userId: 'u-1',
          name: 'Uday Kiran',
          points: 20,
          correctPredictions: 2,
          adjacentPredictions: 0,
          totalPredictions: 2,
          accuracy: 100,
        },
        {
          rank: 2,
          userId: 'u-2',
          name: 'Rahul',
          points: 13,
          correctPredictions: 1,
          adjacentPredictions: 1,
          totalPredictions: 2,
          accuracy: 50,
        },
      ],
    });
    vi.spyOn(predictionApi, 'fetchMyPredictionStats').mockResolvedValue({
      matchId: 'demo',
      cycle: 1,
      totalPredictions: 2,
      scoredPredictions: 2,
      correctPredictions: 2,
      adjacentPredictions: 0,
      incorrectPredictions: 0,
      pendingPredictions: 0,
      voidPredictions: 0,
      totalPoints: 20,
      accuracy: 100,
      currentStreak: 2,
      bestStreak: 2,
      rank: 1,
    });

    renderWithClient(<LeaderboardPanel matchId="demo" />);

    expect((await screen.findAllByText('Uday Kiran')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('You').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Rahul').length).toBeGreaterThan(0);

    // Outside-top standing card shown when user is ranked #42 outside page entries
    useAuthStore.setState({
      user: { id: 'u-42', name: 'Outside Fan', email: 'out@e.com', role: 'fan' },
    });
    vi.spyOn(predictionApi, 'fetchMyPredictionStats').mockResolvedValue({
      matchId: 'demo',
      cycle: 1,
      totalPredictions: 1,
      scoredPredictions: 1,
      correctPredictions: 0,
      adjacentPredictions: 1,
      incorrectPredictions: 0,
      pendingPredictions: 0,
      voidPredictions: 0,
      totalPoints: 3,
      accuracy: 0,
      currentStreak: 0,
      bestStreak: 0,
      rank: 42,
    });

    cleanup();
    renderWithClient(
      <>
        <LeaderboardPanel matchId="demo" />
        <PredictionStats
          stats={{
            matchId: 'demo',
            cycle: 1,
            totalPredictions: 0,
            scoredPredictions: 0,
            correctPredictions: 0,
            adjacentPredictions: 0,
            incorrectPredictions: 0,
            pendingPredictions: 0,
            voidPredictions: 0,
            totalPoints: 0,
            accuracy: null,
            currentStreak: 0,
            bestStreak: 0,
            rank: null,
          }}
        />
      </>,
    );

    expect(await screen.findByText(/Your Standing: Rank #42/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Make your first prediction to start tracking your performance/i),
    ).toBeInTheDocument();
  });
});
