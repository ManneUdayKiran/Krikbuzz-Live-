import { afterEach, describe, expect, it } from 'vitest';
import type { BallEvent, LeaderboardEvent } from '@krikbuzz/shared';
import {
  InMemoryEventBus,
  InMemoryMatchStore,
  makeBallEvent,
  openWsClient,
  startWsTestServer,
  waitUntil,
  type WsTestServerHandle,
} from './test-harness.js';

describe('Realtime Leaderboard WebSocket Broadcasting & Revision Ordering (Section 44)', () => {
  const handles: WsTestServerHandle[] = [];

  afterEach(async () => {
    while (handles.length > 0) {
      await handles.pop()!.close();
    }
  });

  it('broadcasts live leaderboard updates to all room clients, deduplicates stale revisions, and keeps ball.seq untouched', async () => {
    const store = new InMemoryMatchStore(['demo']);
    const bus = new InMemoryEventBus();

    const server = await startWsTestServer({ store, bus });
    handles.push(server);

    const client1 = await openWsClient(`${server.url}?matchId=demo&since=0`);
    const client2 = await openWsClient(`${server.url}?matchId=demo&since=0`);
    await waitUntil(() => server.runtime.connections.getConnectionCount('demo') === 2);

    // Emit seq 1 delivery first
    server.commitAndPublishBall('demo', makeBallEvent(1));
    await waitUntil(() => client1.messages.length === 1 && client2.messages.length === 1);

    const rev2Event: LeaderboardEvent = {
      type: 'leaderboard',
      matchId: 'demo',
      cycle: 1,
      innings: 1,
      over: 1,
      revision: 2,
      entries: [
        { rank: 1, userId: 'u-1', name: 'Uday', points: 10, correctPredictions: 1, accuracy: 100 },
      ],
      updatedAt: new Date().toISOString(),
      timestamp: new Date().toISOString(),
    };

    const staleRev1Event: LeaderboardEvent = {
      ...rev2Event,
      revision: 1,
      entries: [
        { rank: 1, userId: 'u-1', name: 'StaleFan', points: 3, correctPredictions: 0, accuracy: 0 },
      ],
    };

    // Publish rev 2, then duplicate rev 2, then out-of-order stale rev 1
    bus.publish('demo', rev2Event);
    bus.publish('demo', rev2Event);
    bus.publish('demo', staleRev1Event);

    await waitUntil(() => client1.messages.length === 2 && client2.messages.length === 2);

    // Brief pause to confirm stale/duplicate revisions are NOT forwarded
    await new Promise((r) => setTimeout(r, 40));
    expect(client1.messages).toHaveLength(2);
    expect(client2.messages).toHaveLength(2);

    const lbMsg = client1.messages[1]!;
    expect(lbMsg.type).toBe('leaderboard');
    if (lbMsg.type === 'leaderboard') {
      expect(lbMsg.revision).toBe(2);
      expect(lbMsg.entries[0]?.['name']).toBe('Uday');
      expect('email' in (lbMsg.entries[0] ?? {})).toBe(false);
    }

    // Ball delivery seq 2 must follow seq 1 seamlessly with zero corruption
    server.commitAndPublishBall('demo', makeBallEvent(2));
    await waitUntil(() => client1.messages.length === 3 && client2.messages.length === 3);
    const balls = client1.messages.filter((m): m is BallEvent => m.type === 'ball');
    expect(balls.map((b) => b.seq)).toEqual([1, 2]);

    client1.ws.close();
    client2.ws.close();
  });
});
