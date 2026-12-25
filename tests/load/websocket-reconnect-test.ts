import fs from 'node:fs';
import path from 'node:path';
import type { BallEvent } from '@krikbuzz/shared';
import WebSocket from 'ws';

interface ReconnectClientState {
  id: number;
  ws: WebSocket | null;
  group: 'steady' | 'reconnect';
  lastSeq: number;
  received: number[];
  seen: Set<number>;
  duplicates: number;
  outOfOrder: number;
  latenciesMs: number[];
  replayDurationMs: number | null;
}

function toHttpBaseUrl(wsUrl: string): string {
  const parsed = new URL(wsUrl);
  return `${parsed.protocol === 'wss:' ? 'https:' : 'http:'}//${parsed.host}`;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  return (await res.json()) as T;
}

function connectClient(
  wsBaseUrl: string,
  matchId: string,
  since: number,
  state: ReconnectClientState,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}?matchId=${encodeURIComponent(matchId)}&since=${since}`);
    state.ws = ws;

    const timer = setTimeout(() => reject(new Error(`Client ${state.id} connect timeout`)), 10_000);

    ws.once('open', () => {
      clearTimeout(timer);
      resolve();
    });
    ws.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    ws.on('message', (data) => {
      const now = Date.now();
      let parsed: unknown;
      try {
        parsed = JSON.parse(data.toString('utf8'));
      } catch {
        return;
      }
      if (!parsed || typeof parsed !== 'object' || (parsed as { type?: unknown }).type !== 'ball') {
        return;
      }
      const ball = parsed as BallEvent;
      if (state.seen.has(ball.seq)) {
        state.duplicates += 1;
        return;
      }
      if (ball.seq < state.lastSeq) {
        state.outOfOrder += 1;
      }
      state.seen.add(ball.seq);
      state.received.push(ball.seq);
      state.lastSeq = ball.seq;
      const sentAt = Date.parse(ball.timestamp);
      if (Number.isFinite(sentAt)) {
        state.latenciesMs.push(Math.max(0, now - sentAt));
      }
    });
  });
}

async function main(): Promise<void> {
  const wsBaseUrl = process.env['WS_TEST_URL'] ?? 'ws://localhost:5000/ws';
  const matchId = process.env['WS_TEST_MATCH_ID'] ?? 'demo';
  const totalClients = Number.parseInt(process.env['WS_TEST_CLIENTS'] ?? '50', 10);
  const reconnectCount = Math.min(totalClients, 20);
  const httpBase = process.env['WS_TEST_HTTP_URL'] ?? toHttpBaseUrl(wsBaseUrl);

  const initialSnapshot = await fetchJson<{ currentSeq: number }>(
    `${httpBase}/api/matches/${encodeURIComponent(matchId)}`,
  );
  const baseSeq = initialSnapshot.currentSeq;

  const clients: ReconnectClientState[] = Array.from({ length: totalClients }, (_, idx) => ({
    id: idx + 1,
    ws: null,
    group: idx < reconnectCount ? 'reconnect' : 'steady',
    lastSeq: baseSeq,
    received: [],
    seen: new Set<number>(),
    duplicates: 0,
    outOfOrder: 0,
    latenciesMs: [],
    replayDurationMs: null,
  }));

  await Promise.all(clients.map((c) => connectClient(wsBaseUrl, matchId, baseSeq, c)));

  // Wait until at least 2 live balls arrive across all clients
  const deadline1 = Date.now() + 30_000;
  while (Date.now() < deadline1 && clients.some((c) => c.received.length < 2)) {
    await new Promise((r) => setTimeout(r, 250));
  }

  // Disconnect first 20 clients and preserve their individual `since` cursors
  const targetReconnectors = clients.filter((c) => c.group === 'reconnect');
  const steadyClients = clients.filter((c) => c.group === 'steady');
  for (const c of targetReconnectors) {
    c.ws?.close(1000, 'Simulated disconnect');
    c.ws = null;
  }

  // Wait for steady clients to receive >= 10 additional live deliveries
  const baselineSteadySeq = Math.max(...steadyClients.map((c) => c.lastSeq));
  const targetWaitSeq = baselineSteadySeq + 10;
  const deadline2 = Date.now() + 45_000;
  while (
    Date.now() < deadline2 &&
    Math.min(...steadyClients.map((c) => c.lastSeq)) < targetWaitSeq
  ) {
    await new Promise((r) => setTimeout(r, 250));
  }

  // Reconnect the 20 clients with their individual last processed sequences
  await Promise.all(
    targetReconnectors.map(async (c) => {
      const startedAt = Date.now();
      await connectClient(wsBaseUrl, matchId, c.lastSeq, c);
      c.replayDurationMs = Date.now() - startedAt;
    }),
  );

  // Collect a few more live deliveries during convergence
  await new Promise((r) => setTimeout(r, 6000));

  const authoritative = await fetchJson<{ balls: BallEvent[] }>(
    `${httpBase}/api/matches/${encodeURIComponent(matchId)}/balls?since=${baseSeq}`,
  );
  const expectedSeqs = authoritative.balls.map((b) => b.seq);

  await new Promise((r) => setTimeout(r, 1500));
  for (const c of clients) {
    c.ws?.close(1000, 'Reconnect test finished');
  }

  let missingCount = 0;
  let duplicateCount = 0;
  let outOfOrderCount = 0;
  for (const c of clients) {
    duplicateCount += c.duplicates;
    outOfOrderCount += c.outOfOrder;
    for (const seq of expectedSeqs) {
      if (!c.seen.has(seq)) {
        missingCount += 1;
      }
    }
  }

  const passed =
    expectedSeqs.length >= 12 &&
    missingCount === 0 &&
    duplicateCount === 0 &&
    outOfOrderCount === 0;

  const result = {
    timestamp: new Date().toISOString(),
    totalClients,
    reconnectedClients: targetReconnectors.length,
    steadyClients: steadyClients.length,
    expectedSequenceCount: expectedSeqs.length,
    missingCount,
    duplicateCount,
    outOfOrderCount,
    passed,
  };

  const reportsDir = path.resolve(process.cwd(), 'reports');
  fs.mkdirSync(reportsDir, { recursive: true });
  fs.writeFileSync(
    path.join(reportsDir, 'ws-reconnect-report.json'),
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result, null, 2));

  if (!passed) {
    process.exitCode = 1;
  }
}

void main().catch((err) => {
  console.error('WebSocket reconnect load test failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
