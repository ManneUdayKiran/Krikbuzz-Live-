import { ThemeProvider } from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessageDto } from '@krikbuzz/shared';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import { FanChatPanel } from '../components/chat/FanChatPanel';
import * as chatApi from '../services/chatApi';
import { useAuthStore } from '../stores/authStore';
import { useChatStore } from '../stores/chatStore';
import { useMatchStore } from '../stores/matchStore';
import { krikbuzzTheme } from '../theme/theme';

function makeMsg(
  id: string,
  chatSeq: number,
  text: string,
  userId = 'u-other',
  name = 'Rahul',
): ChatMessageDto {
  return {
    id,
    matchId: 'demo',
    chatSeq,
    user: { id: userId, name },
    text,
    replyTo: null,
    createdAt: new Date(1_700_000_000_000 + chatSeq * 1000).toISOString(),
  };
}

function makeAxiosError(
  status: number,
  code: string,
  message: string,
  retryAfterSeconds?: number,
): AxiosError {
  const err = new AxiosError(message, String(status), undefined, undefined, {
    status,
    statusText: 'Error',
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders() },
    data: {
      error: { code, message, ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}) },
    },
  });
  vi.spyOn(axios, 'isAxiosError').mockReturnValue(true);
  return err;
}

describe('Module 8 Frontend Fan Chat Component & Store Tests (Section 43)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    useChatStore.getState().resetAllChats();
    useMatchStore.getState().resetMatch();
    useMatchStore.setState({
      matchId: 'demo',
      connectionStatus: 'CONNECTED',
      score: 120,
      wickets: 2,
    });
    useAuthStore.setState({
      status: 'anonymous',
      user: null,
      token: null,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function renderChat() {
    return render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider theme={krikbuzzTheme}>
          <MemoryRouter initialEntries={['/match/demo/chat']}>
            <FanChatPanel matchId="demo" />
          </MemoryRouter>
        </ThemeProvider>
      </QueryClientProvider>,
    );
  }

  it('renders approved history as safe plain text, displays real presence, and shows sign-in CTA for guests', async () => {
    vi.spyOn(chatApi, 'fetchChatHistory').mockResolvedValue({
      messages: [
        makeMsg('m-1', 1, 'చాలా బాగా ఆడుతున్నాడు! 👏'),
        makeMsg('m-2', 2, '<img src=x onerror=alert(1)>'),
      ],
      hasMore: false,
      latestChatSeq: 2,
    });

    renderChat();

    expect(await screen.findByText('చాలా బాగా ఆడుతున్నాడు! 👏')).toBeInTheDocument();
    // Script/HTML payload must render visibly as escaped plain text, never executed as an img element
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(document.querySelector('img[src="x"]')).toBeNull();
    expect(screen.getByText('Sign in to join the conversation.')).toBeInTheDocument();

    useChatStore.getState().setConnectedSessions('demo', 42);
    expect(await screen.findByText('42 connected')).toBeInTheDocument();
  });

  it('supports composing, emoji insertion, Enter/Shift+Enter, IME guard, reply preview, and HTTP/WS deduplication', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      status: 'authenticated',
      user: { id: 'u-fan', name: 'Uday Kiran', email: 'u@e.com', role: 'fan' },
      token: 'tok',
    });

    vi.spyOn(chatApi, 'fetchChatHistory').mockResolvedValue({
      messages: [makeMsg('m-1', 1, 'Massive over incoming!', 'u-other', 'Priya')],
      hasMore: false,
      latestChatSeq: 1,
    });

    const createdDto = makeMsg('m-new-1', 2, 'What a six! 🏏', 'u-fan', 'Uday Kiran');
    const postSpy = vi.spyOn(chatApi, 'postChatMessage').mockImplementation(async () => {
      // Simulate WebSocket event arriving BEFORE HTTP 201 returns
      useChatStore.getState().receiveWebSocketChat('demo', createdDto);
      return { message: createdDto };
    });

    renderChat();

    expect(await screen.findByText('Massive over incoming!')).toBeInTheDocument();

    // Open Reply preview and cancel, then reopen
    const replyBtn = screen.getByRole('button', { name: /Reply to Priya/i });
    await user.click(replyBtn);
    expect(screen.getByText('Replying to Priya')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel reply' }));
    expect(screen.queryByText('Replying to Priya')).not.toBeInTheDocument();

    const input = screen.getByLabelText('Chat message input');
    await user.type(input, 'What a six!');

    // Open emoji picker and insert 🏏
    await user.click(screen.getByRole('button', { name: 'Open emoji picker' }));
    await user.click(screen.getByRole('button', { name: 'Insert Cricket bat and ball' }));
    expect((input as HTMLTextAreaElement).value).toContain('🏏');

    // Shift+Enter inserts newline rather than submitting
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    expect(postSpy).not.toHaveBeenCalled();

    // IME composition Enter does not submit
    fireEvent.keyDown(input, { key: 'Enter', nativeEvent: { isComposing: true } });
    // Enter submits cleanly
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(1));

    // Message deduplicated to exactly ONE entry despite both WS + HTTP confirmation
    expect(await screen.findAllByText('What a six! 🏏')).toHaveLength(1);
    expect((input as HTMLTextAreaElement).value).toBe('');
  });

  it('displays 422 guidelines alert, 429 rate-limit countdown, and 503 unavailability while preserving draft and offline safety', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      status: 'authenticated',
      user: { id: 'u-fan', name: 'Uday Kiran', email: 'u@e.com', role: 'fan' },
      token: 'tok',
    });

    vi.spyOn(chatApi, 'fetchChatHistory').mockResolvedValue({
      messages: [],
      hasMore: false,
      latestChatSeq: 0,
    });

    const postSpy = vi
      .spyOn(chatApi, 'postChatMessage')
      .mockRejectedValueOnce(
        makeAxiosError(422, 'MESSAGE_BLOCKED', 'Your message violates the chat guidelines.'),
      )
      .mockRejectedValueOnce(makeAxiosError(429, 'CHAT_RATE_LIMIT_EXCEEDED', 'Too fast', 6))
      .mockRejectedValueOnce(
        makeAxiosError(
          503,
          'MODERATION_UNAVAILABLE',
          'Chat moderation is temporarily unavailable. Please try again.',
        ),
      );

    renderChat();

    const input = await screen.findByLabelText('Chat message input');
    await user.type(input, 'Draft message kept safe');

    // 422 moderation block
    await user.click(screen.getByRole('button', { name: 'Send chat message' }));
    expect(
      await screen.findByText('Your message violates the chat guidelines.'),
    ).toBeInTheDocument();
    expect((input as HTMLTextAreaElement).value).toBe('Draft message kept safe');

    // 429 rate limit
    await user.click(screen.getByRole('button', { name: 'Send chat message' }));
    expect(
      await screen.findByText(/You're sending messages too quickly\. Try again in 6 seconds\./i),
    ).toBeInTheDocument();

    // 503 provider outage
    await user.click(screen.getByRole('button', { name: 'Send chat message' }));
    expect(
      await screen.findByText('Chat moderation is temporarily unavailable. Please try again.'),
    ).toBeInTheDocument();
    expect(postSpy).toHaveBeenCalledTimes(3);

    // Offline state disables composer while keeping draft and score intact
    useMatchStore.getState().setConnectionStatus('OFFLINE');
    expect(await screen.findByText('Offline — draft preserved')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send chat message' })).toBeDisabled();
    expect(useMatchStore.getState().score).toBe(120);
  });

  it('recovers missed chat messages on reconnect using latestChatSeq without duplicate entries', async () => {
    useAuthStore.setState({
      status: 'authenticated',
      user: { id: 'u-fan', name: 'Uday Kiran', email: 'u@e.com', role: 'fan' },
      token: 'tok',
    });

    const histSpy = vi
      .spyOn(chatApi, 'fetchChatHistory')
      .mockResolvedValueOnce({
        messages: [makeMsg('m-1', 1, 'First ball hype')],
        hasMore: false,
        latestChatSeq: 1,
      })
      .mockResolvedValueOnce({
        messages: [makeMsg('m-2', 2, 'Missed while offline')],
        hasMore: false,
        latestChatSeq: 2,
      });

    renderChat();
    expect(await screen.findByText('First ball hype')).toBeInTheDocument();

    // Simulate temporary disconnect followed by reconnection
    useMatchStore.getState().setConnectionStatus('RECONNECTING');
    await waitFor(() => expect(useMatchStore.getState().connectionStatus).toBe('RECONNECTING'));
    useMatchStore.getState().setConnectionStatus('CONNECTED');

    expect(await screen.findByText('Missed while offline')).toBeInTheDocument();
    expect(histSpy).toHaveBeenLastCalledWith('demo', { since: 1, limit: 100 });
  });
});
