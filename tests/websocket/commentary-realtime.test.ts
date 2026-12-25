import { afterEach, describe, expect, it } from 'vitest';
import type { ClaimedOutboxEvent } from '@krikbuzz/database';
import { mapOutboxRowToRealtimeEvent } from '../../apps/worker/src/services/event-publisher.js';
import {
  makeBallEvent,
  openWsClient,
  startWsTestServer,
  waitUntil,
  type WsTestServerHandle,
} from './test-harness.js';

describe('WebSocket Asynchronous Commentary Broadcast, Ordering & Stale Revision Tests (Section 37)', () => {
  const handles: WsTestServerHandle[] = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      await h.close();
    }
  });

  it('delivers balls immediately before delayed AI commentary, handles reverse-order AI arrival, and suppresses stale versions cleanly', async () => {
    const server = await startWsTestServer();
    handles.push(server);

    const client1 = await openWsClient(`${server.url}?matchId=demo&since=0`);
    const client2 = await openWsClient(`${server.url}?matchId=demo&since=0`);
    const otherRoom = await openWsClient(`${server.url}?matchId=other&since=0`);

    // 1. Balls 1 and 2 arrive immediately with PENDING commentary while slow AI runs asynchronously
    server.commitAndPublishBall(
      'demo',
      makeBallEvent(1, { commentary: null, commentaryStatus: 'PENDING' }),
    );
    server.commitAndPublishBall(
      'demo',
      makeBallEvent(2, {
        runsOffBat: 6,
        boundaryType: 'SIX',
        runs: 6,
        commentary: null,
        commentaryStatus: 'PENDING',
      }),
    );

    await waitUntil(
      () =>
        client1.messages.filter((m) => m.type === 'ball').length === 2 &&
        client2.messages.filter((m) => m.type === 'ball').length === 2,
    );

    // Simulate slow asynchronous AI delay where seq=2 completes BEFORE seq=1
    await new Promise((r) => setTimeout(r, 120));

    const outboxSeq2 = mapOutboxRowToRealtimeEvent({
      id: 'outbox-cmd-2',
      matchId: 'demo',
      eventType: 'COMMENTARY_GENERATED',
      aggregateId: 'ball-2',
      idempotencyKey: 'commentary:ball-2:version:1',
      seq: 2n,
      payload: {
        type: 'commentary',
        matchId: 'demo',
        seq: 2,
        cycle: 1,
        innings: 1,
        ballId: 'ball-2',
        version: 1,
        text: 'SIX! Rohit Sharma sends Starc into the stands.',
        source: 'ai',
        status: 'COMPLETED',
        model: 'llama-3.1-8b-instant',
        generatedAt: new Date().toISOString(),
      },
      attempts: 1,
      createdAt: new Date(),
    } as ClaimedOutboxEvent);

    const outboxSeq1FallbackV1 = mapOutboxRowToRealtimeEvent({
      id: 'outbox-cmd-1-v1',
      matchId: 'demo',
      eventType: 'COMMENTARY_GENERATED',
      aggregateId: 'ball-1',
      idempotencyKey: 'commentary:ball-1:version:1',
      seq: 1n,
      payload: {
        type: 'commentary',
        matchId: 'demo',
        seq: 1,
        version: 1,
        text: 'Rohit Sharma takes a single.',
        source: 'template',
        status: 'FALLBACK',
      },
      attempts: 1,
      createdAt: new Date(),
    } as ClaimedOutboxEvent);

    const outboxSeq1AiV2 = mapOutboxRowToRealtimeEvent({
      id: 'outbox-cmd-1-v2',
      matchId: 'demo',
      eventType: 'COMMENTARY_GENERATED',
      aggregateId: 'ball-1',
      idempotencyKey: 'commentary:ball-1:version:2',
      seq: 1n,
      payload: {
        type: 'commentary',
        matchId: 'demo',
        seq: 1,
        version: 2,
        text: 'Sharma collects a quick single off Starc.',
        source: 'ai',
        status: 'COMPLETED',
        model: 'llama-3.1-8b-instant',
      },
      attempts: 1,
      createdAt: new Date(),
    } as ClaimedOutboxEvent);

    server.bus.publish('demo', outboxSeq2!);
    server.bus.publish('demo', outboxSeq1AiV2!);
    // Late stale v1 fallback and duplicate v2 must be suppressed at the router!
    server.bus.publish('demo', outboxSeq1FallbackV1!);
    server.bus.publish('demo', outboxSeq1AiV2!);

    await waitUntil(
      () =>
        client1.messages.filter((m) => m.type === 'commentary').length === 2 &&
        client2.messages.filter((m) => m.type === 'commentary').length === 2,
    );

    await new Promise((r) => setTimeout(r, 60));
    // Total commentary events per client must remain 2 (stale v1 & duplicate v2 suppressed)
    expect(client1.messages.filter((m) => m.type === 'commentary')).toHaveLength(2);
    expect(otherRoom.messages).toHaveLength(0);
    // Commentary never increments match Ball seq
    expect(server.runtime.coordinator.getLatestContiguousSeq('demo')).toBe(2);

    client1.ws.close();
    client2.ws.close();
    otherRoom.ws.close();
  });
});
