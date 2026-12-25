import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import pino from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import type { BallEvent, RealtimeMatchEvent, SummaryEvent } from '@krikbuzz/shared';
import WebSocket from 'ws';
import {
  createWebSocketRuntime,
  type RealtimeWebSocketRuntime,
} from '../../apps/backend/src/websocket/index.js';
import {
  healthRouter,
  setServerDraining,
} from '../../apps/backend/src/modules/health/health.routes.js';
import {
  InMemoryEventBus,
  InMemoryMatchStore,
  makeBallEvent,
  openWsClient,
  waitUntil,
} from '../websocket/test-harness.js';

interface DualInstanceHandle {
  instanceId: string;
  httpBaseUrl: string;
  wsUrl: string;
  runtime: RealtimeWebSocketRuntime;
  httpServer: http.Server;
  close: () => Promise<void>;
}

async function startDualBackendInstance(params: {
  instanceId: string;
  store: InMemoryMatchStore;
  bus: InMemoryEventBus;
}): Promise<DualInstanceHandle> {
  const app = express();
  app.use((_req, res, next) => {
    res.setHeader('X-Instance-Id', params.instanceId);
    next();
  });
  app.use('/api', healthRouter);

  const httpServer = http.createServer(app);
  const runtime = createWebSocketRuntime({
    httpServer,
    dataSource: params.store,
    eventBus: params.bus,
    logger: pino({ level: 'silent' }),
    config: {
      heartbeatIntervalMs: 60_000,
      reconciliationIntervalMs: 80,
      replayBatchSize: 25,
      allowedOrigins: ['http://localhost:5173', 'http://localhost:8080'],
    },
  });

  await runtime.start();
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const { port } = httpServer.address() as AddressInfo;

  return {
    instanceId: params.instanceId,
    httpBaseUrl: `http://127.0.0.1:${port}`,
    wsUrl: `ws://127.0.0.1:${port}/ws`,
    runtime,
    httpServer,
    close: async () => {
      await runtime.shutdown();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };
}

describe('Module 11 Two-Instance Horizontal Scaling & Failover WebSocket Tests', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    setServerDraining(false);
    while (closers.length > 0) {
      const fn = closers.pop()!;
      await fn().catch(() => undefined);
    }
  });

  it('fans out balls and 3-highlight summary events across 50 concurrent WS clients split across Instance A & Instance B, and recovers seamlessly on Instance A failover', async () => {
    const store = new InMemoryMatchStore(['demo']);
    const bus = new InMemoryEventBus();

    const instanceA = await startDualBackendInstance({ instanceId: 'backend-a', store, bus });
    const instanceB = await startDualBackendInstance({ instanceId: 'backend-b', store, bus });
    closers.push(instanceA.close, instanceB.close);

    // Verify distinct instance headers & ready status
    const healthA = await fetch(`${instanceA.httpBaseUrl}/api/health`);
    const healthB = await fetch(`${instanceB.httpBaseUrl}/api/health`);
    expect(healthA.status).toBe(200);
    expect(healthA.headers.get('x-instance-id')).toBe('backend-a');
    expect(healthB.status).toBe(200);
    expect(healthB.headers.get('x-instance-id')).toBe('backend-b');

    // Connect 25 clients to Instance A + 25 clients to Instance B (50 total)
    const clientsA = await Promise.all(
      Array.from({ length: 25 }, () => openWsClient(`${instanceA.wsUrl}?matchId=demo&since=0`)),
    );
    const clientsB = await Promise.all(
      Array.from({ length: 25 }, () => openWsClient(`${instanceB.wsUrl}?matchId=demo&since=0`)),
    );

    const allClients = [...clientsA, ...clientsB];
    const commitAndFanOut = (seq: number) => {
      const ball = store.commitBall('demo', makeBallEvent(seq));
      bus.publish('demo', ball);
    };

    for (let seq = 1; seq <= 6; seq += 1) {
      commitAndFanOut(seq);
    }

    await waitUntil(
      () =>
        allClients.every(
          (c) => c.messages.filter((m): m is BallEvent => m.type === 'ball').length === 6,
        ),
      8_000,
    );

    // Verify strict ascending order and zero duplicates across all 50 clients
    for (const c of allClients) {
      const seqs = c.messages.filter((m): m is BallEvent => m.type === 'ball').map((m) => m.seq);
      expect(seqs).toEqual([1, 2, 3, 4, 5, 6]);
    }

    // Broadcast summary event with 3 highlights + ensure duplicate lower/equal fallback does not duplicate
    const summaryAi: SummaryEvent = {
      type: 'summary',
      matchId: 'demo',
      cycle: 1,
      innings: 1,
      inningsId: 'inn-1',
      version: 1,
      sourceSeq: 6,
      team: 'India',
      score: { runs: 6, wickets: 0, overs: '1.0' },
      summary: 'India posted 6/0 in 1.0 overs against Australia.',
      highlights: ['H1', 'H2', 'H3'],
      source: 'ai',
      status: 'COMPLETED',
      model: 'llama-3.1-8b-instant',
      generatedAt: new Date().toISOString(),
      timestamp: new Date().toISOString(),
    };
    const duplicateSummarySameVersion: SummaryEvent = {
      ...summaryAi,
      source: 'template',
      status: 'FALLBACK',
    };
    bus.publish('demo', summaryAi);
    bus.publish('demo', duplicateSummarySameVersion);

    await waitUntil(
      () =>
        allClients.every(
          (c) => c.messages.filter((m): m is SummaryEvent => m.type === 'summary').length >= 1,
        ),
      5_000,
    );

    // Exact 1 summary received per client due to version+source dedupe
    for (const c of allClients) {
      const sumMsgs = c.messages.filter((m): m is SummaryEvent => m.type === 'summary');
      expect(sumMsgs).toHaveLength(1);
      expect(sumMsgs[0]?.highlights).toHaveLength(3);
      expect(sumMsgs[0]?.source).toBe('ai');
    }

    // Simulate Instance A graceful drain and failover while deliveries 7..9 commit
    await instanceA.close();
    commitAndFanOut(7);
    commitAndFanOut(8);

    // Failover clients that were on Instance A reconnect to Instance B using since=6
    const reconnectedClients = await Promise.all(
      Array.from({ length: 25 }, () => openWsClient(`${instanceB.wsUrl}?matchId=demo&since=6`)),
    );

    // Commit delivery 9 live after reconnect
    commitAndFanOut(9);

    await waitUntil(
      () =>
        reconnectedClients.every(
          (c) => c.messages.filter((m): m is BallEvent => m.type === 'ball').length === 3,
        ) &&
        clientsB.every(
          (c) => c.messages.filter((m): m is BallEvent => m.type === 'ball').length === 9,
        ),
      8_000,
    );

    for (const c of reconnectedClients) {
      const seqs = c.messages.filter((m): m is BallEvent => m.type === 'ball').map((m) => m.seq);
      expect(seqs).toEqual([7, 8, 9]);
      c.ws.close();
    }
    for (const c of clientsB) {
      const seqs = c.messages.filter((m): m is BallEvent => m.type === 'ball').map((m) => m.seq);
      expect(seqs).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      c.ws.close();
    }
    for (const c of clientsA) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.close();
      }
    }
    // Reference RealtimeMatchEvent import cleanly
    const sampleEvt: RealtimeMatchEvent = summaryAi;
    expect(sampleEvt.type).toBe('summary');
  });
});
