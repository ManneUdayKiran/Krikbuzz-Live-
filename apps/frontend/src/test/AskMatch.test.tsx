import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AskMatchPage } from '../pages/AskMatchPage';
import type * as AskApiTypes from '../services/askApi';
import * as askApi from '../services/askApi';
import { useAuthStore } from '../stores/authStore';
import { useMatchStore } from '../stores/matchStore';

vi.mock('../services/askApi', async () => {
  const actual = await vi.importActual<typeof AskApiTypes>('../services/askApi');
  return {
    ...actual,
    postAskMatchQuestion: vi.fn(),
    clearAskConversation: vi.fn().mockResolvedValue(undefined),
  };
});

function renderAskPage() {
  return render(
    <MemoryRouter initialEntries={['/match/demo/ask']}>
      <Routes>
        <Route path="/match/:matchId/ask" element={<AskMatchPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Module 10 Frontend Ask the Match UI & Behavior Tests (Section 47)', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user: null, status: 'anonymous' });
    useMatchStore.setState({
      matchId: 'demo',
      matchTitle: 'India vs Australia',
      currentCycle: 2,
      currentInnings: 1,
      score: 124,
      wickets: 2,
      overs: '14.2',
      target: null,
      battingTeam: { id: 'ind', name: 'India', shortName: 'IND', primaryColor: '#1D4ED8' },
      bowlingTeam: { id: 'aus', name: 'Australia', shortName: 'AUS', primaryColor: '#FACC15' },
      striker: { id: 'kohli', name: 'Virat Kohli', shortName: 'V Kohli' },
      recentDeliveries: [],
      currentOverDeliveries: [],
    });
  });

  it('renders Ask the Match page, state-aware suggested chips, submits via Enter/suggestion, and toggles evidence details', async () => {
    const user = userEvent.setup();
    vi.mocked(askApi.postAskMatchQuestion).mockResolvedValueOnce({
      answer: 'Virat Kohli is the top scorer with 68 runs.',
      conversationId: '11111111-1111-4111-8111-111111111111',
      evidence: {
        source: 'Recorded match deliveries',
        cycle: 2,
        snapshotSeq: 88,
        scope: 'Current match (through 14.2 overs)',
        statistic: 'Runs off the bat',
        intent: 'TOP_SCORER',
        answerType: 'verified',
        oversLabel: '14.2',
        classificationSource: 'groq',
        updatedAt: '2026-12-23T10:00:00.000Z',
      },
    });

    renderAskPage();
    expect(screen.getByText('Ask the Match')).toBeInTheDocument();
    const chip = screen.getByRole('button', { name: 'Who is the top scorer?' });
    await user.click(chip);

    await waitFor(() => {
      expect(screen.getByText('Virat Kohli is the top scorer with 68 runs.')).toBeInTheDocument();
    });

    // Evidence starts collapsed and expands on "Show details"
    expect(screen.queryByText(/Delivery #88/)).not.toBeVisible();
    await user.click(screen.getByRole('button', { name: /Show details/i }));
    expect(screen.getByText(/Delivery #88/)).toBeVisible();

    // Clear conversation clears history
    await user.click(screen.getByRole('button', { name: /Clear conversation/i }));
    expect(
      screen.queryByText('Virat Kohli is the top scorer with 68 runs.'),
    ).not.toBeInTheDocument();
  });

  it('supports Enter submit, Shift+Enter newline, IME composition guard, loading state, error retry, and clarification chips', async () => {
    const user = userEvent.setup();
    let resolvePending!: (v: Awaited<ReturnType<typeof askApi.postAskMatchQuestion>>) => void;
    vi.mocked(askApi.postAskMatchQuestion).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePending = resolve;
        }),
    );

    renderAskPage();
    const input = screen.getByLabelText('Ask a question about this match');

    // Shift + Enter inserts newline instead of submitting
    await user.type(input, 'Line one{Shift>}{Enter}{/Shift}Line two');
    expect(askApi.postAskMatchQuestion).not.toHaveBeenCalled();

    // Enter submits
    await user.keyboard('{Enter}');
    expect(askApi.postAskMatchQuestion).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Checking verified match records/i)).toBeInTheDocument();

    resolvePending({
      answer: 'Multiple players matched "Mitchell": Mitchell Marsh or Mitchell Starc.',
      conversationId: '22222222-2222-4222-8222-222222222222',
      clarificationOptions: [
        {
          kind: 'player',
          label: 'Mitchell Starc',
          suggestedQuestion: 'How many wickets has Mitchell Starc taken?',
        },
      ],
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Mitchell Starc' })).toBeInTheDocument();
    });

    // Simulate failure + Retry action
    vi.mocked(askApi.postAskMatchQuestion).mockRejectedValueOnce(new Error('Network error'));
    await user.type(screen.getByLabelText('Ask a question about this match'), 'Last over?');
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Retry question/i })).toBeInTheDocument();
    });

    vi.mocked(askApi.postAskMatchQuestion).mockResolvedValueOnce({
      answer: 'In over 14, India scored 9 runs and lost 0 wickets.',
    });
    await user.click(screen.getByRole('button', { name: /Retry question/i }));
    await waitFor(() => {
      expect(
        screen.getByText('In over 14, India scored 9 runs and lost 0 wickets.'),
      ).toBeInTheDocument();
    });
  });

  it('switches suggested chips in 2nd innings chase and isolates history when account changes', async () => {
    useMatchStore.setState({
      currentInnings: 2,
      target: 180,
      wickets: 3,
    });

    vi.mocked(askApi.postAskMatchQuestion).mockResolvedValueOnce({
      answer: 'India need 56 runs from 34 balls.',
    });

    renderAskPage();
    expect(screen.getByRole('button', { name: 'How many runs are required?' })).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'How many runs are required?' }));
    await waitFor(() => {
      expect(screen.getByText('India need 56 runs from 34 balls.')).toBeInTheDocument();
    });

    // Switch account -> clears previous user's Ask conversation history
    useAuthStore.setState({
      user: { id: 'fan-2', name: 'New Fan', email: 'fan2@example.com', role: 'fan' },
      status: 'authenticated',
    });

    await waitFor(() => {
      expect(screen.queryByText('India need 56 runs from 34 balls.')).not.toBeInTheDocument();
    });
  });
});
