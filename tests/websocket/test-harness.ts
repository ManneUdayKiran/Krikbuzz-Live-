import http from 'node:http';
import type { AddressInfo } from 'node:net';
import pino from 'pino';
import type { BallEvent, RealtimeMatchEvent } from '@krikbuzz/shared';
import WebSocket from 'ws';
import {
  createWebSocketRuntime,
  type BallRangeResult,
  type MatchWatermark,
  type RealtimeEventBus,
  type RealtimeMatchDataSource,
  type RealtimeWebSocketRuntime,
  type ReplayTestHooks,
  type WebSocketServerConfig,
} from '../../apps/backend/src/websocket/index.js';

export function makeBallEvent(seq: number, overrides: Partial<BallEvent> = {}): BallEvent {
  const over = Math.floor((seq - 1) / 6) + 1;
  const ball = ((seq - 1) % 6) + 1;
  const legalBalls = overrides.isLegal === false ? seq - 1 : seq;
  const runs = overrides.runs ?? 1;

  return {
    type: 'ball',
    matchId: 'demo',
    seq,
    cycle: 1,
    innings: 1,
    over,
    ball: overrides.isLegal === false ? null : ball,
    deliveryNumber: ball,
    displayBall: `${over - 1}.${ball}`,
    batsman: 'Rohit Sharma',
    nonStriker: 'Shubman Gill',
    bowler: 'Mitchell Starc',
    runs,
    runsOffBat: overrides.runsOffBat ?? runs,
    extras: overrides.extras ?? 0,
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
      runs: seq,
      wickets: 0,
      overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
      legalBalls,
      runRate: 6.0,
    },
    commentary: null,
    commentaryStatus: 'PENDING',
    timestamp: new Date().toISOString(),
    ...overrides,
  };
}

export class InMemoryMatchStore implements RealtimeMatchDataSource {
  private readonly matches = new Map<
    string,
    { ballsPerOver: number; currentSeq: number; balls: BallEvent[] }
  >();

  constructor(initialMatchIds: string[] = ['demo']) {
    for (const id of initialMatchIds) {
      this.matches.set(id, { ballsPerOver: 6, currentSeq: 0, balls: [] });
    }
  }

  public addMatch(matchId: string, ballsPerOver = 6): void {
    if (!this.matches.has(matchId)) {
      this.matches.set(matchId, { ballsPerOver, currentSeq: 0, balls: [] });
    }
  }

  public commitBall(matchId: string, ball: BallEvent): BallEvent {
    const match = this.matches.get(matchId);
    if (!match) {
      throw new Error(`Unknown match ${matchId}`);
    }
    const stored: BallEvent = { ...ball, matchId };
    match.balls.push(stored);
    if (stored.seq > match.currentSeq) {
      match.currentSeq = stored.seq;
    }
    return stored;
  }

  public async getMatchWatermark(matchId: string): Promise<MatchWatermark> {
    const match = this.matches.get(matchId);
    if (!match) {
      return { exists: false, currentSeq: 0, ballsPerOver: 6 };
    }
    return {
      exists: true,
      currentSeq: match.currentSeq,
      ballsPerOver: match.ballsPerOver,
    };
  }

  public async getBallsInRange(params: {
    matchId: string;
    afterSeq: number;
    upToSeq: number;
    batchSize: number;
  }): Promise<BallRangeResult> {
    const match = this.matches.get(params.matchId);
    if (!match) {
      return { events: [], lastSeq: params.afterSeq, hasMore: false };
    }

    const filtered = match.balls
      .filter((b) => b.seq > params.afterSeq && b.seq <= params.upToSeq)
      .sort((a, b) => a.seq - b.seq);

    const slice = filtered.slice(0, params.batchSize);
    const last = slice[slice.length - 1];
    return {
      events: slice,
      lastSeq: last ? last.seq : params.afterSeq,
      hasMore: filtered.length > slice.length,
    };
  }

  public async getBatchWatermarks(
    matchIds: string[],
  ): Promise<Map<string, { currentSeq: number; ballsPerOver: number }>> {
    const out = new Map<string, { currentSeq: number; ballsPerOver: number }>();
    for (const id of matchIds) {
      const match = this.matches.get(id);
      if (match) {
        out.set(id, { currentSeq: match.currentSeq, ballsPerOver: match.ballsPerOver });
      }
    }
    return out;
  }
}

export class InMemoryEventBus implements RealtimeEventBus {
  private readonly handlers = new Set<(matchId: string, event: RealtimeMatchEvent) => void>();
  private readonly reconnectHandlers = new Set<() => void>();
  private connected = false;

  public async connect(): Promise<void> {
    this.connected = true;
  }

  public async disconnect(): Promise<void> {
    this.connected = false;
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public onEvent(handler: (matchId: string, event: RealtimeMatchEvent) => void): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  public onReconnect(handler: () => void): () => void {
    this.reconnectHandlers.add(handler);
    return () => this.reconnectHandlers.delete(handler);
  }

  public publish(matchId: string, event: RealtimeMatchEvent): void {
    if (!this.connected) {
      return;
    }
    for (const handler of this.handlers) {
      handler(matchId, event);
    }
  }

  public simulateReconnect(): void {
    this.connected = true;
    for (const handler of this.reconnectHandlers) {
      handler();
    }
  }
}

export interface WsTestServerHandle {
  url: string;
  port: number;
  store: InMemoryMatchStore;
  bus: InMemoryEventBus;
  runtime: RealtimeWebSocketRuntime;
  httpServer: http.Server;
  commitAndPublishBall: (matchId: string, ball: BallEvent) => void;
  close: () => Promise<void>;
}

export async function startWsTestServer(
  options: {
    store?: InMemoryMatchStore;
    bus?: InMemoryEventBus;
    config?: Partial<WebSocketServerConfig>;
    replayTestHooks?: ReplayTestHooks;
  } = {},
): Promise<WsTestServerHandle> {
  const store = options.store ?? new InMemoryMatchStore(['demo', 'other']);
  const bus = options.bus ?? new InMemoryEventBus();
  const logger = pino({ level: 'silent' });
  const httpServer = http.createServer();

  const runtime = createWebSocketRuntime({
    httpServer,
    dataSource: store,
    eventBus: bus,
    logger,
    config: {
      heartbeatIntervalMs: 60_000,
      reconciliationIntervalMs: 100,
      replayBatchSize: 25,
      allowedOrigins: ['http://localhost:5173'],
      ...options.config,
    },
    ...(options.replayTestHooks ? { replayTestHooks: options.replayTestHooks } : {}),
  });

  await runtime.start();
  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });

  const { port } = httpServer.address() as AddressInfo;
  const url = `ws://127.0.0.1:${port}/ws`;

  return {
    url,
    port,
    store,
    bus,
    runtime,
    httpServer,
    commitAndPublishBall: (matchId: string, ball: BallEvent) => {
      const committed = store.commitBall(matchId, ball);
      bus.publish(matchId, committed);
    },
    close: async () => {
      await runtime.shutdown();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };
}

export async function openWsClient(
  url: string,
  headers?: Record<string, string>,
): Promise<{ ws: WebSocket; messages: RealtimeMatchEvent[]; rawMessages: string[] }> {
  const messages: RealtimeMatchEvent[] = [];
  const rawMessages: string[] = [];

  const ws = new WebSocket(url, headers ? { headers } : undefined);
  ws.on('message', (data) => {
    const text = typeof data === 'string' ? data : data.toString('utf8');
    rawMessages.push(text);
    messages.push(JSON.parse(text) as RealtimeMatchEvent);
  });

  await new Promise<void>((resolve, reject) => {
    const onOpen = () => {
      ws.off('error', onErr);
      resolve();
    };
    const onErr = (err: Error) => {
      ws.off('open', onOpen);
      reject(err);
    };
    ws.once('open', onOpen);
    ws.once('error', onErr);
  });

  return { ws, messages, rawMessages };
}

export async function expectUpgradeRejected(
  url: string,
  expectedStatus: number,
  headers?: Record<string, string>,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const ws = new WebSocket(url, headers ? { headers } : undefined);
    let settled = false;

    ws.on('unexpected-response', (_req, res) => {
      settled = true;
      res.resume();
      ws.terminate();
      if (res.statusCode === expectedStatus) {
        resolve();
      } else {
        reject(new Error(`Expected status ${expectedStatus}, got ${String(res.statusCode)}`));
      }
    });

    ws.on('open', () => {
      if (!settled) {
        settled = true;
        ws.terminate();
        reject(new Error(`Expected rejection (${expectedStatus}), but connection opened`));
      }
    });

    ws.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}

export async function waitUntil(
  predicate: () => boolean,
  timeoutMs = 3000,
  stepMs = 15,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) {
      return;
    }
    await new Promise((r) => setTimeout(r, stepMs));
  }
  throw new Error(`Condition not met within ${timeoutMs}ms`);
}
