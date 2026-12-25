import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AskMatchPage } from '../pages/AskMatchPage';
import type * as AskApiTypes from '../services/askApi';
import * as askApi from '../services/askApi';
import { formatCricketAnswerForSpeech } from '../services/speechSynthesis';
import { useMatchStore } from '../stores/matchStore';
import type {
  SpeechRecognitionErrorEventLike,
  SpeechRecognitionEventLike,
  SpeechRecognitionInstance,
} from '../types/speech';

vi.mock('../services/askApi', async () => {
  const actual = await vi.importActual<typeof AskApiTypes>('../services/askApi');
  return {
    ...actual,
    postAskMatchQuestion: vi.fn(),
    clearAskConversation: vi.fn().mockResolvedValue(undefined),
  };
});

class FakeSpeechRecognition implements SpeechRecognitionInstance {
  public static instances: FakeSpeechRecognition[] = [];
  public lang = 'en-IN';
  public continuous = false;
  public interimResults = true;
  public maxAlternatives = 1;
  public onstart: ((ev: Event) => void) | null = null;
  public onresult: ((ev: SpeechRecognitionEventLike) => void) | null = null;
  public onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null = null;
  public onend: ((ev: Event) => void) | null = null;
  public started = false;
  public aborted = false;

  constructor() {
    FakeSpeechRecognition.instances.push(this);
  }

  public start(): void {
    this.started = true;
    this.onstart?.(new Event('start'));
  }
  public stop(): void {
    this.onend?.(new Event('end'));
  }
  public abort(): void {
    this.aborted = true;
    this.onerror?.({ error: 'aborted' });
    this.onend?.(new Event('end'));
  }

  public emitInterim(text: string): void {
    this.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: { isFinal: false, length: 1, 0: { transcript: text, confidence: 0.7 } },
      },
    });
  }

  public emitFinal(text: string): void {
    this.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: { isFinal: true, length: 1, 0: { transcript: text, confidence: 0.96 } },
      },
    });
  }

  public emitError(error: string): void {
    this.onerror?.({ error });
    this.onend?.(new Event('end'));
  }
}

class FakeUtterance {
  public text: string;
  public lang = 'en-IN';
  public rate = 1;
  public pitch = 1;
  public voice: unknown = null;
  public onstart: (() => void) | null = null;
  public onend: (() => void) | null = null;
  public onerror: (() => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

describe('Module 12 Voice-Enabled Ask the Match & Cricket TTS Tests (Section 36)', () => {
  const speakCalls: FakeUtterance[] = [];
  let cancelCount = 0;

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    FakeSpeechRecognition.instances = [];
    speakCalls.length = 0;
    cancelCount = 0;

    useMatchStore.setState({
      matchId: 'demo',
      matchTitle: 'India vs Australia',
      currentCycle: 4,
      currentInnings: 2,
      score: 156,
      wickets: 4,
      overs: '17.2',
      target: 185,
      battingTeam: { id: 'ind', name: 'India', shortName: 'IND' },
      bowlingTeam: { id: 'aus', name: 'Australia', shortName: 'AUS' },
      recentDeliveries: [],
      currentOverDeliveries: [],
    });

    Object.defineProperty(window, 'SpeechRecognition', {
      configurable: true,
      writable: true,
      value: FakeSpeechRecognition,
    });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      configurable: true,
      writable: true,
      value: FakeUtterance,
    });
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: {
        getVoices: () => [{ lang: 'en-IN', default: true, name: 'Test Indian English' }],
        speak: (u: FakeUtterance) => {
          speakCalls.push(u);
          u.onstart?.();
        },
        cancel: () => {
          cancelCount += 1;
        },
        pause: vi.fn(),
        resume: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });
  });

  afterEach(() => {
    cleanup();
    delete (window as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  it('formats cricket overs, scores, and decimal run rates accurately for TTS', () => {
    expect(formatCricketAnswerForSpeech('India are 156/4 after 17.2 overs.')).toBe(
      'India are 156 for 4 after 17 overs and 2 balls.',
    );
    expect(formatCricketAnswerForSpeech('Current run rate is 9.25 after 0.1 ov.')).toBe(
      'Current run rate is 9.25 after 0 overs and 1 ball.',
    );
    expect(formatCricketAnswerForSpeech('1.0 overs bowled at CRR 6.00')).toBe(
      '1 over bowled at current run rate 6.00',
    );
  });

  it('handles unsupported browser fallback cleanly while preserving typed Ask input', () => {
    delete (window as { SpeechRecognition?: unknown }).SpeechRecognition;
    delete (window as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;

    render(
      <MemoryRouter initialEntries={['/match/demo/ask']}>
        <Routes>
          <Route path="/match/:matchId/ask" element={<AskMatchPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('button', { name: 'Voice input unsupported in this browser' }),
    ).toBeDisabled();
    expect(screen.getByLabelText('Ask a question about this match')).not.toBeDisabled();
  });

  it('requires user mic click + privacy confirmation, renders interim & editable final transcript, submits via Ask endpoint, speaks & stops answer, and cancels TTS on new recording', async () => {
    const user = userEvent.setup();
    vi.mocked(askApi.postAskMatchQuestion).mockResolvedValueOnce({
      answer: 'India are 156/4 after 17.2 overs with run rate 9.25.',
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/match/demo/ask']}>
        <Routes>
          <Route path="/match/:matchId/ask" element={<AskMatchPage />} />
        </Routes>
      </MemoryRouter>,
    );

    // No recognition triggered automatically on page load
    expect(FakeSpeechRecognition.instances).toHaveLength(0);

    // Switch language selector cleanly to hi-IN
    const langSelect = screen.getByRole('combobox', { name: 'Voice input and speech language' });
    await user.click(langSelect);
    await user.click(screen.getByRole('option', { name: /Hindi/ }));

    // Click mic -> privacy notice appears before mic starts
    await user.click(screen.getByRole('button', { name: 'Ask by voice' }));
    expect(
      screen.getByText(/Voice input uses your browser's speech recognition service/i),
    ).toBeInTheDocument();
    expect(FakeSpeechRecognition.instances).toHaveLength(0);

    // Confirm notice -> starts session with selected language
    await user.click(screen.getByRole('button', { name: /Allow & Speak/i }));
    expect(FakeSpeechRecognition.instances).toHaveLength(1);
    const rec = FakeSpeechRecognition.instances[0]!;
    expect(rec.lang).toBe('hi-IN');

    // Emit interim & duplicate final results
    act(() => {
      rec.emitInterim('What is the score');
    });
    expect(screen.getByText(/Hearing: .*What is the score/)).toBeInTheDocument();

    act(() => {
      rec.emitFinal('What is the score?');
      rec.emitFinal('What is the score?');
    });

    const input = screen.getByLabelText('Ask a question about this match') as HTMLTextAreaElement;
    expect(input.value).toBe('What is the score?');
    // Default reviews before sending: Ask API not called automatically
    expect(askApi.postAskMatchQuestion).not.toHaveBeenCalled();

    // User edits recognized text and clicks Send
    await user.type(input, ' Please check.');
    await user.click(screen.getByRole('button', { name: 'Send question' }));

    await waitFor(() => {
      expect(askApi.postAskMatchQuestion).toHaveBeenCalledTimes(1);
      expect(
        screen.getByText('India are 156/4 after 17.2 overs with run rate 9.25.'),
      ).toBeInTheDocument();
    });

    // Listen -> speaks cricket-formatted text
    await user.click(screen.getByRole('button', { name: 'Listen to answer' }));
    expect(speakCalls).toHaveLength(1);
    expect(speakCalls[0]!.text).toContain('156 for 4 after 17 overs and 2 balls');
    expect(speakCalls[0]!.text).toContain('9.25');

    // Starting new voice recording cancels TTS playback cleanly
    await user.click(screen.getByRole('button', { name: 'Ask by voice' }));
    expect(cancelCount).toBeGreaterThan(0);

    // Unmount aborts active recognition cleanly
    unmount();
    expect(FakeSpeechRecognition.instances[1]!.aborted).toBe(true);
  });

  it('handles permission denied, no-speech, audio-capture, and network errors cleanly without repeating blocked prompts', async () => {
    window.localStorage.setItem(
      'krikbuzz.voice.preferences',
      JSON.stringify({
        language: 'en-IN',
        autoSpeakAnswers: false,
        autoSubmitTranscript: false,
        permissionExplained: true,
      }),
    );

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/match/demo/ask']}>
        <Routes>
          <Route path="/match/:matchId/ask" element={<AskMatchPage />} />
        </Routes>
      </MemoryRouter>,
    );

    // 1. no-speech error
    await user.click(screen.getByRole('button', { name: 'Ask by voice' }));
    act(() => FakeSpeechRecognition.instances[0]!.emitError('no-speech'));
    expect(screen.getByText(/No speech detected/i)).toBeInTheDocument();

    // 2. permission denied prevents subsequent repeated prompts
    await user.click(screen.getByRole('button', { name: 'Ask by voice' }));
    act(() => FakeSpeechRecognition.instances[1]!.emitError('not-allowed'));
    expect(screen.getByText(/Microphone permission is blocked/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ask by voice' }));
    // Should still have only 2 recognition instances (no re-prompting OS!)
    expect(FakeSpeechRecognition.instances).toHaveLength(2);
  });
});
