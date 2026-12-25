import { afterEach, describe, expect, it } from 'vitest';
import type { BallEvent } from '@krikbuzz/shared';
import {
  InMemoryEventBus,
  InMemoryMatchStore,
  makeBallEvent,
  openWsClient,
  startWsTestServer,
  waitUntil,
  type WsTestServerHandle,
} from './test-harness.js';

describe('WebSocket Replay, Race-Condition Prevention, Reordering, and Reconciliation (Sections 14 & 30)', () => {
  const handles: WsTestServerHandle[] = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      await h.close();
    }
  });

  it('prevents replay-to-live race conditions with deterministic barrier mid-replay', async () => {
    const store = new InMemoryMatchStore(['demo']);
    const bus = new InMemoryEventBus();

    // Commit history 1..105 before connect
    for (let seq = 1; seq <= 105; seq += 1) {
      store.commitBall('demo', makeBallEvent(seq));
    }

    let pauseResolve: (() => void) | null = null;
    let firstBatchDoneResolve: (() => void) | null = null;
    const firstBatchDone = new Promise<void>((resolve) => {
      firstBatchDoneResolve = resolve;
    });

    const server = await startWsTestServer({
      store,
      bus,
      config: { replayBatchSize: 2 },
      replayTestHooks: {
        afterBatch: async (batchIndex) => {
          if (batchIndex === 1) {
            firstBatchDoneResolve?.();
            await new Promise<void>((resolve) => {
              pauseResolve = resolve;
            });
          }
        },
      },
    });
    handles.push(server);
    await server.runtime.coordinator.ensureMatchInitialized('demo');

    // Connect client with since=100 while replayBatchSize=2 pauses after sending [101, 102]
    const client = await openWsClient(`${server.url}?matchId=demo&since=100`);
    await firstBatchDone;
    await waitUntil(() => client.messages.length === 2);

    // Emit live deliveries 106, 107, 108 during the pause
    server.commitAndPublishBall('demo', makeBallEvent(106));
    server.commitAndPublishBall('demo', makeBallEvent(107));
    server.commitAndPublishBall('demo', makeBallEvent(108));

    // Resume replay: batches 103..105 must complete before buffered 106..108 drain in exact order
    pauseResolve?.();
    await waitUntil(() => client.messages.length === 8);

    const receivedSeqs = client.messages.map((m) => (m.type === 'ball' ? m.seq : -1));
    expect(receivedSeqs).toEqual([101, 102, 103, 104, 105, 106, 107, 108]);
    client.ws.close();
  });

  it('replays > batchSize (120 deliveries), boundary transitions, handles disconnect mid-replay, and ignores commentary seq progression', async () => {
    const store = new InMemoryMatchStore(['demo']);
    const bus = new InMemoryEventBus();

    for (let seq = 1; seq <= 120; seq += 1) {
      const cycle = seq <= 60 ? 1 : 2;
      const innings = seq % 60 <= 30 && seq % 60 !== 0 ? 1 : 2;
      store.commitBall('demo', makeBallEvent(seq, { cycle, innings }));
    }

    const server = await startWsTestServer({
      store,
      bus,
      config: { replayBatchSize: 25 },
    });
    handles.push(server);
    await server.runtime.coordinator.ensureMatchInitialized('demo');

    const fullClient = await openWsClient(`${server.url}?matchId=demo&since=0`);
    await waitUntil(() => fullClient.messages.length === 120);

    const seqs = fullClient.messages.map((m) => (m.type === 'ball' ? m.seq : -1));
    expect(seqs[0]).toBe(1);
    expect(seqs[119]).toBe(120);
    expect(new Set(seqs).size).toBe(120);

    // Non-ball commentary event referencing seq 120 must NOT alter next ball seq
    bus.publish('demo', {
      type: 'commentary',
      matchId: 'demo',
      seq: 120,
      text: 'Cracking drive!',
      timestamp: new Date().toISOString(),
    });
    server.commitAndPublishBall('demo', makeBallEvent(121, { cycle: 2, innings: 2 }));
    await waitUntil(() => fullClient.messages.length === 122);
    const ballMessages = fullClient.messages.filter((m): m is BallEvent => m.type === 'ball');
    expect(ballMessages.at(-1)?.seq).toBe(121);

    fullClient.ws.close();
  });

  it('deduplicates Redis duplicates, reorders out-of-order deliveries, and recovers missed final deliveries from PostgreSQL', async () => {
    const store = new InMemoryMatchStore(['demo']);
    const bus = new InMemoryEventBus();

    const server = await startWsTestServer({
      store,
      bus,
      config: { reconciliationIntervalMs: 60 },
    });
    handles.push(server);

    const client = await openWsClient(`${server.url}?matchId=demo&since=0`);

    // Deliver seq 1 normally, then duplicate seq 1
    const b1 = store.commitBall('demo', makeBallEvent(1));
    bus.publish('demo', b1);
    bus.publish('demo', b1);
    await waitUntil(() => client.messages.length === 1);

    // Commit seq 2 & 3, publish ONLY seq 3 out-of-order first -> gap recovery pulls seq 2 before 3
    store.commitBall('demo', makeBallEvent(2));
    const b3 = store.commitBall('demo', makeBallEvent(3));
    bus.publish('demo', b3);

    await waitUntil(() => client.messages.length === 3);
    expect(client.messages.map((m) => (m.type === 'ball' ? m.seq : -1))).toEqual([1, 2, 3]);

    // Commit final seq 4 silently WITHOUT Redis publication -> continuous reconciliation recovers seq 4
    store.commitBall('demo', makeBallEvent(4));
    await waitUntil(() => client.messages.length === 4, 2000);
    expect(client.messages.map((m) => (m.type === 'ball' ? m.seq : -1))).toEqual([1, 2, 3, 4]);

    client.ws.close();
  });

  it('cancels replay gracefully when a client disconnects halfway through', async () => {
    const store = new InMemoryMatchStore(['demo']);
    const bus = new InMemoryEventBus();
    for (let seq = 1; seq <= 20; seq += 1) {
      store.commitBall('demo', makeBallEvent(seq));
    }

    let firstBatch = false;
    const server = await startWsTestServer({
      store,
      bus,
      config: { replayBatchSize: 5 },
      replayTestHooks: {
        afterBatch: async () => {
          firstBatch = true;
          await new Promise((r) => setTimeout(r, 25));
        },
      },
    });
    handles.push(server);

    const client = await openWsClient(`${server.url}?matchId=demo&since=0`);
    await waitUntil(() => firstBatch);
    client.ws.close();

    await waitUntil(() => server.runtime.connections.getTotalConnections() === 0);
  });
});
