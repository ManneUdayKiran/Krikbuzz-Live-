import { StrictMode } from 'react';
import { cleanup, render, waitFor } from '@testing-library/react';
import type { BallEvent } from '@krikbuzz/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveMatchPreviewCard } from '../components/scoreboard/LiveMatchPreviewCard';
import * as matchApi from '../services/matchApi';
import { MatchWebSocketClient, type WebSocketConstructor } from '../services/matchWebSocket';
import { useMatchStore } from '../stores/matchStore';
import { buildMatchWebSocketUrl } from '../utils/reconnect';

function makeSnapshot(seq = 10, runs = 42): matchApi.MatchSnapshotResponse {
  return {
    id: 'demo',
    title: 'India vs Australia',
    format: 'T20',
    status: 'live',
    cycle: 1,
    innings: 1,
    currentSeq: seq,
    battingTeam: { id: 'ind', name: 'India', shortName: 'IND' },
    bowlingTeam: { id: 'aus', name: 'Australia', shortName: 'AUS' },
    score: { runs, wickets: 1, legalBalls: 24, overs: '4.0', runRate: 10.5 },
    target: null,
    remainingRuns: null,
    remainingBalls: 96,
    requiredRunRate: null,
    matchPhase: 'POWERPLAY',
    striker: { id: 'p1', name: 'Rohit Sharma', shortName: 'R Sharma' },
    nonStriker: { id: 'p2', name: 'Shubman Gill', shortName: 'S Gill' },
    bowler: { id: 'b1', name: 'Mitchell Starc', shortName: 'M Starc' },
    partnership: { runs: 22, balls: 12 },
    freeHitPending: false,
    currentOver: null,
    recentBalls: [],
    latestCompletedCycle: null,
  };
}

function makeBall(seq: number, totalRuns: number, runsAdded = 1, cycle = 1): BallEvent {
  return {
    type: 'ball',
    matchId: 'demo',
    seq,
    cycle,
    innings: 1,
    over: 5,
    ball: 1,
    deliveryNumber: 1,
    displayBall: '4.1',
    batsman: 'Rohit Sharma',
    nonStriker: 'Shubman Gill',
    bowler: 'Mitchell Starc',
    runs: runsAdded,
    runsOffBat: runsAdded,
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
    score: {
      runs: totalRuns,
      wickets: 1,
      overs: '4.1',
      legalBalls: 25,
      runRate: 10.32,
    },
    commentary: null,
    commentaryStatus: 'PENDING',
    timestamp: new Date().toISOString(),
  };
}

class MockWebSocket {
  public static instances: MockWebSocket[] = [];
  public readonly url: string;
  public readyState = 1;
  public onopen: ((ev: Event) => void) | null = null;
  public onmessage: ((ev: MessageEvent) => void) | null = null;
  public onerror: ((ev: Event) => void) | null = null;
  public onclose: ((ev: CloseEvent) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  public close(code = 1000, reason = ''): void {
    this.readyState = 3;
    this.onclose?.({ code, reason } as CloseEvent);
  }

  public emitOpen(): void {
    this.onopen?.(new Event('open'));
  }

  public emitMessage(payload: unknown): void {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
  }
}

describe('Module 5 Frontend WebSocket, Store, Sequence & Reconnect Tests (Section 35: 1–20)', () => {
  afterEach(() => {
    cleanup();
    useMatchStore.getState().resetMatch();
    MockWebSocket.instances.length = 0;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('constructs ws:// URLs in HTTP dev and wss:// URLs in HTTPS deployment', () => {
    const devUrl = buildMatchWebSocketUrl('demo', 120, {
      location: { protocol: 'http:', host: 'localhost:5173' },
      wsPath: '/ws',
    });
    expect(devUrl).toBe('ws://localhost:5173/ws?matchId=demo&since=120');

    const prodUrl = buildMatchWebSocketUrl('demo', 120, {
      location: { protocol: 'https:', host: 'krikbuzz.example.com' },
      wsPath: '/ws',
    });
    expect(prodUrl).toBe('wss://krikbuzz.example.com/ws?matchId=demo&since=120');
  });

  it('initializes snapshot, updates score once per seq, recovers gaps in order, ignores commentary seq and stale HTTP snapshots, and refreshes on cycle rollover', () => {
    const store = useMatchStore.getState();
    store.initializeSnapshot(makeSnapshot(10, 42));
    expect(useMatchStore.getState().lastProcessedSeq).toBe(10);
    expect(useMatchStore.getState().score).toBe(42);

    // Sequential ball 11
    expect(store.applyBall(makeBall(11, 46, 4))).toEqual({ action: 'applied' });
    expect(useMatchStore.getState().score).toBe(46);
    expect(useMatchStore.getState().lastProcessedSeq).toBe(11);

    // Duplicate seq 11 ignored
    expect(store.applyBall(makeBall(11, 999, 4))).toEqual({ action: 'ignored' });
    expect(useMatchStore.getState().score).toBe(46);

    // Commentary event with seq 11 does not change lastProcessedSeq
    store.applyNonBallEvent({
      type: 'commentary',
      matchId: 'demo',
      seq: 11,
      text: 'Brilliant boundary!',
      timestamp: new Date().toISOString(),
    });
    expect(useMatchStore.getState().lastProcessedSeq).toBe(11);

    // Gap: seq 14 arrives while lastProcessedSeq === 11 -> buffers 14 and reports gapSince: 11
    const gapRes = store.applyBall(makeBall(14, 52, 2));
    expect(gapRes).toEqual({ action: 'gap', gapSince: 11 });
    expect(useMatchStore.getState().isRecovering).toBe(true);
    expect(useMatchStore.getState().lastProcessedSeq).toBe(11);

    // Complete recovery with 12 & 13 -> drains 12, 13, and buffered 14 atomically!
    store.completeRecovery('demo', [makeBall(13, 50, 2), makeBall(12, 48, 2)]);
    expect(useMatchStore.getState().lastProcessedSeq).toBe(14);
    expect(useMatchStore.getState().score).toBe(52);
    expect(useMatchStore.getState().isRecovering).toBe(false);

    // Older HTTP snapshot (seq 12) must not overwrite newer seq 14 WebSocket state
    store.initializeSnapshot(makeSnapshot(12, 48));
    expect(useMatchStore.getState().lastProcessedSeq).toBe(14);
    expect(useMatchStore.getState().score).toBe(52);

    // Cycle rollover on seq 15 triggers needsSnapshotRefresh and updates cycle
    store.applyBall(makeBall(15, 1, 1, 2));
    expect(useMatchStore.getState().currentCycle).toBe(2);
    expect(useMatchStore.getState().needsSnapshotRefresh).toBe(true);
  });

  it('handles exponential reconnect, intentional disconnect, browser online/offline, and stale socket generation checks with fake timers', () => {
    vi.useFakeTimers();

    let cursor = 5;
    const client = new MatchWebSocketClient({
      WebSocketClass: MockWebSocket as unknown as WebSocketConstructor,
      getSinceCursor: () => cursor,
      initialReconnectDelayMs: 500,
      maxReconnectDelayMs: 15_000,
      randomFn: () => 0,
    });

    const statuses: string[] = [];
    const receivedSeqs: number[] = [];
    client.subscribe({
      onStatusChange: (u) => statuses.push(u.state),
      onEvent: (ev) => {
        if (ev.type === 'ball') {
          receivedSeqs.push(ev.seq);
        }
      },
    });

    client.connect('demo', 5);
    expect(MockWebSocket.instances).toHaveLength(1);
    const ws1 = MockWebSocket.instances[0]!;
    ws1.emitOpen();
    expect(client.getConnectionState()).toBe('CONNECTED');

    // Simulate delivering ball 6 -> cursor advances
    cursor = 6;
    ws1.emitMessage(makeBall(6, 20));
    expect(receivedSeqs).toEqual([6]);

    // Unexpected drop triggers single exponential backoff reconnect using cursor=6
    ws1.onclose?.({ code: 1006, reason: 'Network drop' } as CloseEvent);
    expect(client.getConnectionState()).toBe('RECONNECTING');

    vi.advanceTimersByTime(500);
    expect(MockWebSocket.instances).toHaveLength(2);
    const ws2 = MockWebSocket.instances[1]!;
    expect(ws2.url).toContain('since=6');

    // Stale message on old ws1 must be ignored because generation incremented
    ws1.emitMessage(makeBall(999, 999));
    expect(receivedSeqs).toEqual([6]);

    ws2.emitOpen();
    expect(client.getConnectionState()).toBe('CONNECTED');

    // Offline event enters OFFLINE without reconnect storm, then online reconnects immediately
    window.dispatchEvent(new Event('offline'));
    expect(client.getConnectionState()).toBe('OFFLINE');
    vi.advanceTimersByTime(5000);
    expect(MockWebSocket.instances).toHaveLength(2);

    window.dispatchEvent(new Event('online'));
    expect(MockWebSocket.instances).toHaveLength(3);

    // Intentional disconnect prevents future reconnect timers
    client.disconnect();
    expect(client.getConnectionState()).toBe('CLOSED');
    vi.advanceTimersByTime(30_000);
    expect(MockWebSocket.instances).toHaveLength(3);
  });

  it('prevents duplicate socket connections under React Strict Mode double-mount', async () => {
    const mockWsClass = vi.fn().mockImplementation((url: string) => new MockWebSocket(url));
    (globalThis as unknown as { WebSocket: WebSocketConstructor }).WebSocket =
      mockWsClass as unknown as WebSocketConstructor;

    const snapSpy = vi
      .spyOn(matchApi, 'fetchMatchSnapshot')
      .mockResolvedValue(makeSnapshot(20, 88));

    const rendered = render(
      <StrictMode>
        <LiveMatchPreviewCard matchId="demo" />
      </StrictMode>,
    );

    await waitFor(() => {
      expect(mockWsClass).toHaveBeenCalledTimes(1);
    });
    expect(snapSpy).toHaveBeenCalledTimes(1);

    rendered.unmount();
  });
});
