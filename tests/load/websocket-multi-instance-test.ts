import fs from 'node:fs';
import path from 'node:path';
import type { BallEvent } from '@krikbuzz/shared';
import WebSocket from 'ws';

interface MultiClient {
  id: number;
  instance: 'A' | 'B';
  ws: WebSocket | null;
  seqs: number[];
  seen: Set<number>;
  duplicates: number;
}

function toHttp(wsUrl: string): string {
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

function openClient(
  wsUrl: string,
  matchId: string,
  since: number,
  client: MultiClient,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsUrl}?matchId=${encodeURIComponent(matchId)}&since=${since}`);
    client.ws = ws;
    const t = setTimeout(() => reject(new Error(`Timeout connecting client ${client.id}`)), 10_000);
    ws.once('open', () => {
      clearTimeout(t);
      resolve();
    });
    ws.once('error', (err) => {
      clearTimeout(t);
      reject(err);
    });
    ws.on('message', (data) => {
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
      if (client.seen.has(ball.seq)) {
        client.duplicates += 1;
        return;
      }
      client.seen.add(ball.seq);
      client.seqs.push(ball.seq);
    });
  });
}

async function main(): Promise<void> {
  const urlA = process.env['WS_TEST_URL_A'] ?? 'ws://localhost:5000/ws';
  const urlB = process.env['WS_TEST_URL_B'] ?? 'ws://localhost:5001/ws';
  const matchId = process.env['WS_TEST_MATCH_ID'] ?? 'demo';

  const snap = await fetchJson<{ currentSeq: number }>(
    `${toHttp(urlA)}/api/matches/${encodeURIComponent(matchId)}`,
  );
  const startSeq = snap.currentSeq;

  const clientsA: MultiClient[] = Array.from({ length: 25 }, (_, i) => ({
    id: i + 1,
    instance: 'A',
    ws: null,
    seqs: [],
    seen: new Set(),
    duplicates: 0,
  }));

  const clientsB: MultiClient[] = Array.from({ length: 25 }, (_, i) => ({
    id: i + 26,
    instance: 'B',
    ws: null,
    seqs: [],
    seen: new Set(),
    duplicates: 0,
  }));

  await Promise.all([
    ...clientsA.map((c) => openClient(urlA, matchId, startSeq, c)),
    ...clientsB.map((c) => openClient(urlB, matchId, startSeq, c)),
  ]);

  await new Promise((r) => setTimeout(r, 15_000));

  // Cross-instance failover: disconnect 10 clients from A and reconnect them to B
  const failoverClients = clientsA.slice(0, 10);
  for (const c of failoverClients) {
    c.ws?.close(1000, 'Failover to B');
    const lastCursor = c.seqs.length > 0 ? c.seqs[c.seqs.length - 1]! : startSeq;
    await openClient(urlB, matchId, lastCursor, c);
  }

  await new Promise((r) => setTimeout(r, 8000));

  const authBalls = await fetchJson<{ balls: BallEvent[] }>(
    `${toHttp(urlB)}/api/matches/${encodeURIComponent(matchId)}/balls?since=${startSeq}`,
  );
  const expectedSeqs = authBalls.balls.map((b) => b.seq);

  await new Promise((r) => setTimeout(r, 1500));
  for (const c of [...clientsA, ...clientsB]) {
    c.ws?.close(1000, 'Multi-instance test finished');
  }

  let missing = 0;
  let duplicates = 0;
  for (const c of [...clientsA, ...clientsB]) {
    duplicates += c.duplicates;
    for (const seq of expectedSeqs) {
      if (!c.seen.has(seq)) {
        missing += 1;
      }
    }
  }

  const passed = expectedSeqs.length > 0 && missing === 0 && duplicates === 0;
  const result = {
    timestamp: new Date().toISOString(),
    urlA,
    urlB,
    expectedDeliveries: expectedSeqs.length,
    missing,
    duplicates,
    passed,
  };

  const reportsDir = path.resolve(process.cwd(), 'reports');
  fs.mkdirSync(reportsDir, { recursive: true });
  fs.writeFileSync(
    path.join(reportsDir, 'ws-multi-instance-report.json'),
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result, null, 2));

  if (!passed) {
    process.exitCode = 1;
  }
}

void main().catch((err) => {
  console.error('Multi-instance test failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
