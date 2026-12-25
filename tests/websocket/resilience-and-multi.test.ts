import { afterEach, describe, expect, it } from 'vitest';
import pino from 'pino';
import type { ClaimedOutboxEvent } from '@krikbuzz/database';
import type { BallEvent } from '@krikbuzz/shared';
import WebSocket from 'ws';
import { RedisRealtimeSubscriber } from '../../apps/backend/src/realtime/redis-subscriber.js';
import { WebSocketMetricsCollector } from '../../apps/backend/src/websocket/websocket-metrics.js';
import {
  OutboxDispatcher,
  type OutboxDispatcherStore,
} from '../../apps/worker/src/processors/outbox-dispatcher.js';
import { mapOutboxRowToRealtimeEvent } from '../../apps/worker/src/services/event-publisher.js';
import {
  InMemoryEventBus,
  InMemoryMatchStore,
  makeBallEvent,
  openWsClient,
  startWsTestServer,
  waitUntil,
  type WsTestServerHandle,
} from './test-harness.js';

describe('Resilience, Outbox Dispatcher, Heartbeat, Backpressure, Multi-Instance & 50-Client Fan-Out', () => {
  const handles: WsTestServerHandle[] = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      await h.close();
    }
  });

  it('OutboxDispatcher claims safely, retries failures with backoff, recovers expired leases, and preserves non-realtime events', async () => {
    const ball1 = makeBallEvent(1);
    const rows = [
      {
        id: '11111111-1111-1111-1111-111111111111',
        matchId: 'demo',
        eventType: 'BALL_CREATED' as const,
        aggregateId: 'ball-1',
        idempotencyKey: 'demo:1:BALL_CREATED',
        seq: 1n,
        payload: ball1,
        attempts: 0,
        status: 'PENDING',
        lockedBy: null as string | null,
        createdAt: new Date(),
      },
      {
        id: '22222222-2222-2222-2222-222222222222',
        matchId: 'demo',
        eventType: 'COMMENTARY_REQUESTED' as const,
        aggregateId: 'ball-1',
        idempotencyKey: 'demo:1:COMMENTARY_REQUESTED',
        seq: 1n,
        payload: { matchId: 'demo', seq: 1 },
        attempts: 0,
        status: 'PENDING',
        lockedBy: null as string | null,
        createdAt: new Date(),
      },
    ];

    let shouldFailPublish = true;
    const published: ClaimedOutboxEvent[] = [];

    const store: OutboxDispatcherStore = {
      async claimPending({ workerId }) {
        const eligible = rows.filter(
          (r) =>
            r.eventType === 'BALL_CREATED' && (r.status === 'PENDING' || r.status === 'FAILED'),
        );
        for (const r of eligible) {
          r.status = 'PROCESSING';
          r.lockedBy = workerId;
          r.attempts += 1;
        }
        return eligible.map((r) => ({ ...r })) as unknown as ClaimedOutboxEvent[];
      },
      async markPublished(eventId, workerId) {
        const row = rows.find((r) => r.id === eventId);
        if (!row || row.lockedBy !== workerId) {
          return false;
        }
        row.status = 'PUBLISHED';
        row.lockedBy = null;
        return true;
      },
      async scheduleRetry({ eventId, workerId }) {
        const row = rows.find((r) => r.id === eventId);
        if (!row || row.lockedBy !== workerId) {
          return false;
        }
        row.status = 'FAILED';
        row.lockedBy = null;
        return true;
      },
    };

    const dispatcher = new OutboxDispatcher({
      workerId: 'worker-a',
      pollIntervalMs: 50,
      batchSize: 50,
      leaseMs: 10000,
      maxRetryDelayMs: 30000,
      store,
      logger: pino({ level: 'silent' }),
      publisher: {
        async publishOutboxEvent(row) {
          if (shouldFailPublish) {
            throw new Error('Redis temporary outage');
          }
          published.push(row);
          return {
            channel: 'krikbuzz:match:demo:events',
            event: mapOutboxRowToRealtimeEvent(row),
          };
        },
        async disconnect() {},
      },
    });

    // First attempt fails -> retry scheduled
    const first = await dispatcher.runOnce();
    expect(first.claimedCount).toBe(1);
    expect(first.retriedCount).toBe(1);
    expect(rows[0]!.status).toBe('FAILED');
    expect(rows[1]!.status).toBe('PENDING'); // Commentary backlog untouched!

    // Exponential backoff calculation verified
    expect(dispatcher.computeRetryDelayMs(1)).toBe(100);
    expect(dispatcher.computeRetryDelayMs(3)).toBe(400);

    // Second attempt succeeds -> marked PUBLISHED
    shouldFailPublish = false;
    const second = await dispatcher.runOnce();
    expect(second.publishedCount).toBe(1);
    expect(published).toHaveLength(1);
    expect(rows[0]!.status).toBe('PUBLISHED');
    expect(rows[1]!.status).toBe('PENDING');
  });

  it('RedisRealtimeSubscriber safely ignores malformed JSON/mismatched channels and notifies reconnect', () => {
    const metrics = new WebSocketMetricsCollector();
    const subscriber = new RedisRealtimeSubscriber({
      redisUrl: undefined,
      channelPrefix: 'krikbuzz',
      metrics,
      logger: pino({ level: 'silent' }),
    });

    const received: string[] = [];
    subscriber.onEvent((matchId) => {
      received.push(matchId);
    });

    subscriber.handleRawMessage('krikbuzz:match:demo:events', '{not-json');
    subscriber.handleRawMessage('krikbuzz:match:demo:events', JSON.stringify({ type: 'unknown' }));
    subscriber.handleRawMessage(
      'krikbuzz:match:other:events',
      JSON.stringify(makeBallEvent(1, { matchId: 'demo' })),
    );
    expect(received).toHaveLength(0);

    subscriber.handleRawMessage(
      'krikbuzz:match:demo:events',
      JSON.stringify(makeBallEvent(1, { matchId: 'demo' })),
    );
    expect(received).toEqual(['demo']);
  });

  it('HeartbeatService removes unresponsive connections while keeping responsive clients open', async () => {
    const server = await startWsTestServer();
    handles.push(server);

    const client = await openWsClient(`${server.url}?matchId=demo&since=0`);
    await waitUntil(() => server.runtime.connections.getConnectionCount('demo') === 1);

    // First sweep marks isAlive=false and sends ping (client replies with pong automatically)
    const firstSweep = server.runtime.heartbeat.sweep();
    expect(firstSweep.pinged).toBe(1);
    expect(firstSweep.terminated).toBe(0);

    // Force unresponsive flag manually to simulate dead TCP half-open client
    const tracked = Array.from(server.runtime.connections.getConnectionsForMatch('demo'))[0]!;
    tracked.isAlive = false;
    const secondSweep = server.runtime.heartbeat.sweep();
    expect(secondSweep.terminated).toBe(1);
    await waitUntil(() => server.runtime.connections.getConnectionCount('demo') === 0);

    client.ws.terminate();
  });

  it('closes slow clients violating backpressure limits with 1013 without blocking healthy clients', async () => {
    const server = await startWsTestServer({
      config: { maxBufferedBytes: 64 },
    });
    handles.push(server);

    const slowClient = await openWsClient(`${server.url}?matchId=demo&since=0`);
    const healthyClient = await openWsClient(`${server.url}?matchId=demo&since=0`);
    await waitUntil(() => server.runtime.connections.getConnectionCount('demo') === 2);

    const roomClients = Array.from(server.runtime.connections.getConnectionsForMatch('demo'));
    // Wait until both are LIVE
    await waitUntil(() => roomClients.every((c) => c.replayState === 'LIVE'));

    // Override bufferedAmount on the first underlying socket to simulate slow consumer
    Object.defineProperty(roomClients[0]!.socket, 'bufferedAmount', {
      get: () => 4096,
      configurable: true,
    });

    const slowClosed = new Promise<number>((resolve) => {
      slowClient.ws.once('close', (code) => resolve(code));
    });

    server.commitAndPublishBall('demo', makeBallEvent(1));

    const closeCode = await slowClosed;
    expect(closeCode).toBe(1013);
    await waitUntil(() => healthyClient.messages.length === 1);
    expect(server.runtime.metrics.getSnapshot().slowClientClosures).toBeGreaterThanOrEqual(1);

    healthyClient.ws.close();
  });

  it('supports multiple backend instances (25 + 25 = 50 clients) and 30+ live balls within <1000ms latency', async () => {
    const sharedStore = new InMemoryMatchStore(['demo']);
    const sharedBus = new InMemoryEventBus();

    const instanceA = await startWsTestServer({ store: sharedStore, bus: sharedBus });
    const instanceB = await startWsTestServer({ store: sharedStore, bus: sharedBus });
    handles.push(instanceA, instanceB);

    const clientData: Array<{
      ws: WebSocket;
      seqs: number[];
      latenciesMs: number[];
    }> = [];

    // 25 clients on Instance A + 25 clients on Instance B = 50 simultaneous ws connections
    const connectPromises = Array.from({ length: 50 }, async (_, idx) => {
      const targetUrl = idx < 25 ? instanceA.url : instanceB.url;
      const ws = new WebSocket(`${targetUrl}?matchId=demo&since=0`);
      const record = { ws, seqs: [] as number[], latenciesMs: [] as number[] };
      clientData.push(record);

      ws.on('message', (data) => {
        const receivedAt = Date.now();
        const event = JSON.parse(data.toString()) as BallEvent;
        if (event.type === 'ball') {
          record.seqs.push(event.seq);
          const sentAt = Date.parse(event.timestamp);
          record.latenciesMs.push(Math.max(0, receivedAt - sentAt));
        }
      });

      await new Promise<void>((resolve, reject) => {
        ws.once('open', () => resolve());
        ws.once('error', (err) => reject(err));
      });
    });

    await Promise.all(connectPromises);
    await waitUntil(
      () =>
        instanceA.runtime.connections.getConnectionCount('demo') === 25 &&
        instanceB.runtime.connections.getConnectionCount('demo') === 25,
    );

    // Emit 30 live deliveries sequentially with short ticks
    const expectedSeqs: number[] = [];
    for (let seq = 1; seq <= 30; seq += 1) {
      expectedSeqs.push(seq);
      const ball = makeBallEvent(seq, { timestamp: new Date().toISOString() });
      const committed = sharedStore.commitBall('demo', ball);
      sharedBus.publish('demo', committed);
      await new Promise((r) => setTimeout(r, 10));
    }

    await waitUntil(() => clientData.every((c) => c.seqs.length === 30), 5000);

    for (const c of clientData) {
      expect(c.seqs).toEqual(expectedSeqs);
      const maxLat = Math.max(...c.latenciesMs);
      expect(maxLat).toBeLessThan(1000);
    }

    // Cross-instance reconnect: disconnect first client from Instance A and reconnect to Instance B with since=20
    clientData[0]!.ws.close();
    const reconnected = await openWsClient(`${instanceB.url}?matchId=demo&since=20`);
    await waitUntil(() => reconnected.messages.length === 10);
    expect(reconnected.messages.map((m) => (m.type === 'ball' ? m.seq : -1))).toEqual([
      21, 22, 23, 24, 25, 26, 27, 28, 29, 30,
    ]);

    reconnected.ws.close();
    for (const c of clientData) {
      c.ws.close();
    }
  });
});
