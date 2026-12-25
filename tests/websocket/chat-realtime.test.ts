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

describe('WebSocket Fan Chat, Deduplication, Room Isolation & Presence Tests (Section 42)', () => {
  const handles: WsTestServerHandle[] = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      await h.close();
    }
  });

  it('broadcasts CHAT_APPROVED to matching room, deduplicates repeated events, isolates unrelated matches, and reports presence', async () => {
    const server = await startWsTestServer({
      config: {
        enablePresenceBroadcast: true,
        reconciliationIntervalMs: 5000,
      },
    });
    handles.push(server);

    // Seed an existing ball seq=5 in demo and seq=2 in other so clients join live cleanly
    for (let s = 1; s <= 5; s += 1) {
      server.store.commitBall('demo', makeBallEvent(s));
    }
    for (let s = 1; s <= 2; s += 1) {
      server.store.commitBall('other', makeBallEvent(s, { matchId: 'other' }));
    }

    const clientA = await openWsClient(`${server.url}?matchId=demo&since=5`);
    const clientB = await openWsClient(`${server.url}?matchId=demo&since=5`);
    const clientC = await openWsClient(`${server.url}?matchId=other&since=2`);

    await waitUntil(
      () =>
        clientA.messages.some((m) => m.type === 'presence' && m.connectedSessions === 2) &&
        clientC.messages.some((m) => m.type === 'presence' && m.connectedSessions === 1),
    );

    const outboxRow: ClaimedOutboxEvent = {
      id: 'outbox-chat-1',
      matchId: 'demo',
      eventType: 'CHAT_APPROVED',
      aggregateId: 'msg-1',
      idempotencyKey: 'chat:msg-1:approved',
      seq: null,
      payload: {
        id: 'msg-1',
        matchId: 'demo',
        chatSeq: 1,
        user: { id: 'u-1', name: 'Uday Kiran' },
        text: 'What a six!',
        replyTo: null,
        createdAt: new Date().toISOString(),
      },
      attempts: 1,
      createdAt: new Date(),
    };

    const mapped = mapOutboxRowToRealtimeEvent(outboxRow);
    expect(mapped).not.toBeNull();
    expect(mapped!.type).toBe('chat');

    // Emit twice via Redis bus to simulate duplicate outbox/Redis delivery
    server.bus.publish('demo', mapped!);
    server.bus.publish('demo', mapped!);

    await waitUntil(
      () =>
        clientA.messages.filter((m) => m.type === 'chat').length === 1 &&
        clientB.messages.filter((m) => m.type === 'chat').length === 1,
    );

    await new Promise((r) => setTimeout(r, 80));
    expect(clientA.messages.filter((m) => m.type === 'chat')).toHaveLength(1);
    expect(clientB.messages.filter((m) => m.type === 'chat')).toHaveLength(1);
    expect(clientC.messages.filter((m) => m.type === 'chat')).toHaveLength(0);

    // Chat messages never advance ball sequence
    expect(server.runtime.coordinator.getLatestContiguousSeq('demo')).toBe(5);

    clientA.ws.close();
    clientB.ws.close();
    clientC.ws.close();
  });
});
