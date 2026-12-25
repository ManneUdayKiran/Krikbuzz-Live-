import { afterEach, describe, expect, it } from 'vitest';
import {
  expectUpgradeRejected,
  makeBallEvent,
  openWsClient,
  startWsTestServer,
  waitUntil,
  type WsTestServerHandle,
} from './test-harness.js';

describe('WebSocket Connection, Validation, Rooms, and Delivery Contract (Section 29)', () => {
  const handles: WsTestServerHandle[] = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      await h.close();
    }
  });

  it('connects without auth, validates params/origins, and rejects invalid upgrade cursors', async () => {
    const server = await startWsTestServer();
    handles.push(server);

    server.store.commitBall('demo', makeBallEvent(1));
    server.store.commitBall('demo', makeBallEvent(2));

    // Standard unauthenticated ws client connects without Origin or subprotocol
    const client = await openWsClient(`${server.url}?matchId=demo`);
    await waitUntil(() => client.messages.length === 2);
    expect(client.messages.map((m) => (m.type === 'ball' ? m.seq : -1))).toEqual([1, 2]);
    client.ws.close();

    // Missing/unknown matchId and invalid/future cursors
    await expectUpgradeRejected(`${server.url}`, 400);
    await expectUpgradeRejected(`${server.url}?matchId=unknown&since=0`, 404);
    await expectUpgradeRejected(`${server.url}?matchId=demo&since=-1`, 400);
    await expectUpgradeRejected(`${server.url}?matchId=demo&since=abc`, 400);
    await expectUpgradeRejected(`${server.url}?matchId=demo&since=1.5`, 400);
    await expectUpgradeRejected(`${server.url}?matchId=demo&since=1e2`, 400);
    await expectUpgradeRejected(`${server.url}?matchId=demo&since=0&since=1`, 400);
    await expectUpgradeRejected(`${server.url}?matchId=demo&since=999`, 409);
    await expectUpgradeRejected(`${server.url}?matchId=demo&since=0`, 403, {
      Origin: 'https://malicious.example.com',
    });

    // Wrong HTTP path rejected
    await expectUpgradeRejected(`ws://127.0.0.1:${server.port}/socket.io/?matchId=demo`, 404);
  });

  it('replays seq > since excluding since, delivers wides/no-balls/wickets as integer seq JSON, and cleans empty rooms', async () => {
    const server = await startWsTestServer();
    handles.push(server);

    server.commitAndPublishBall('demo', makeBallEvent(1));
    server.commitAndPublishBall(
      'demo',
      makeBallEvent(2, { isLegal: false, extraType: 'WIDE', extras: 1, runsOffBat: 0, runs: 1 }),
    );
    server.commitAndPublishBall(
      'demo',
      makeBallEvent(3, {
        isLegal: false,
        extraType: 'NO_BALL',
        extras: 1,
        runsOffBat: 4,
        runs: 5,
      }),
    );

    const c1 = await openWsClient(`${server.url}?matchId=demo&since=1`);
    const c2 = await openWsClient(`${server.url}?matchId=demo&since=0`);
    const otherRoom = await openWsClient(`${server.url}?matchId=other&since=0`);

    await waitUntil(() => c1.messages.length === 2 && c2.messages.length === 3);
    expect(c1.messages.map((m) => (m.type === 'ball' ? m.seq : -1))).toEqual([2, 3]);
    expect(c2.messages.map((m) => (m.type === 'ball' ? m.seq : -1))).toEqual([1, 2, 3]);
    expect(otherRoom.messages).toHaveLength(0);

    // Emit live wicket delivery
    server.commitAndPublishBall(
      'demo',
      makeBallEvent(4, {
        runs: 0,
        runsOffBat: 0,
        isWicket: true,
        wicketType: 'BOWLED',
        dismissedPlayer: 'Rohit Sharma',
      }),
    );

    await waitUntil(() => c1.messages.length === 3 && c2.messages.length === 4);

    // Validate JSON payload structure & integer seq
    for (const raw of c1.rawMessages) {
      const parsed = JSON.parse(raw) as { type: string; seq: unknown };
      expect(parsed.type).toBe('ball');
      expect(Number.isInteger(parsed.seq)).toBe(true);
    }

    const wicketMsg = c1.messages[2]!;
    expect(
      wicketMsg.type === 'ball' && wicketMsg.isWicket && wicketMsg.wicketType === 'BOWLED',
    ).toBe(true);
    expect(otherRoom.messages).toHaveLength(0);
    expect(server.runtime.connections.getConnectionCount('demo')).toBe(2);

    // Closing all room clients cleans up the room map
    c1.ws.close();
    c2.ws.close();
    otherRoom.ws.close();

    await waitUntil(
      () =>
        server.runtime.connections.getConnectionCount('demo') === 0 &&
        server.runtime.connections.getConnectionCount('other') === 0 &&
        server.runtime.connections.getTotalConnections() === 0,
    );
  });
});
