import fs from 'node:fs';
import path from 'node:path';
import type { BallEvent } from '@krikbuzz/shared';
import WebSocket from 'ws';

interface ScaleClient {
  id: number;
  target: 'nginx' | 'backend-a' | 'backend-b';
  ws: WebSocket | null;
  latenciesMs: number[];
  seqs: number[];
  seen: Set<number>;
  duplicates: number;
}

function connectWs(url: string, client: ScaleClient): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    client.ws = ws;
    const timeout = setTimeout(
      () => reject(new Error(`Timeout connecting client #${client.id}`)),
      10_000,
    );
    ws.once('open', () => {
      clearTimeout(timeout);
      resolve();
    });
    ws.once('error', (err) => {
      clearTimeout(timeout);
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
      const emittedMs = Date.parse(ball.timestamp);
      if (Number.isFinite(emittedMs)) {
        client.latenciesMs.push(Math.max(0, Date.now() - emittedMs));
      }
    });
  });
}

async function checkReachable(url: string): Promise<{ ok: boolean; instanceId: string | null }> {
  try {
    const res = await fetch(url);
    return {
      ok: res.ok,
      instanceId: res.headers.get('x-instance-id'),
    };
  } catch {
    return { ok: false, instanceId: null };
  }
}

async function main(): Promise<void> {
  const nginxHttp = process.env['SCALED_HTTP_URL'] ?? 'http://localhost:8080';
  const nginxWs = process.env['SCALED_WS_URL'] ?? 'ws://localhost:8080/ws';
  const backendAWs = process.env['SCALE_WS_URL_A'] ?? 'ws://localhost:5000/ws';
  const backendBWs = process.env['SCALE_WS_URL_B'] ?? 'ws://localhost:5001/ws';
  const matchId = process.env['SCALE_MATCH_ID'] ?? 'demo';
  const durationMs = Number(process.env['SCALE_DURATION_MS'] ?? '25000');

  const nginxCheck = await checkReachable(`${nginxHttp}/api/health`);
  if (!nginxCheck.ok) {
    console.error(
      `Scaled NGINX entrypoint (${nginxHttp}/api/health) is unreachable. Start scaled stack with "npm run scale:up" before running live scale load tests.`,
    );
    process.exitCode = 1;
    return;
  }

  // Verify load-balanced distribution across instances behind NGINX
  const instanceSeen = new Set<string>();
  for (let i = 0; i < 16; i += 1) {
    const check = await checkReachable(`${nginxHttp}/api/health`);
    if (check.instanceId) instanceSeen.add(check.instanceId);
  }

  const snapRes = await fetch(`${nginxHttp}/api/matches/${encodeURIComponent(matchId)}`);
  if (!snapRes.ok) {
    throw new Error(`Failed to fetch snapshot from ${nginxHttp}: HTTP ${snapRes.status}`);
  }
  const snap = (await snapRes.json()) as { currentSeq: number };
  const since = snap.currentSeq;

  // 25 direct Backend A + 25 direct Backend B + 20 through NGINX (70 concurrent native WS clients)
  const clients: ScaleClient[] = [
    ...Array.from({ length: 25 }, (_, i) => ({
      id: i + 1,
      target: 'backend-a' as const,
      ws: null,
      latenciesMs: [],
      seqs: [],
      seen: new Set<number>(),
      duplicates: 0,
    })),
    ...Array.from({ length: 25 }, (_, i) => ({
      id: i + 26,
      target: 'backend-b' as const,
      ws: null,
      latenciesMs: [],
      seqs: [],
      seen: new Set<number>(),
      duplicates: 0,
    })),
    ...Array.from({ length: 20 }, (_, i) => ({
      id: i + 51,
      target: 'nginx' as const,
      ws: null,
      latenciesMs: [],
      seqs: [],
      seen: new Set<number>(),
      duplicates: 0,
    })),
  ];

  await Promise.all(
    clients.map((c) => {
      const base =
        c.target === 'backend-a' ? backendAWs : c.target === 'backend-b' ? backendBWs : nginxWs;
      return connectWs(`${base}?matchId=${encodeURIComponent(matchId)}&since=${since}`, c);
    }),
  );

  await new Promise((r) => setTimeout(r, durationMs));

  for (const c of clients) {
    c.ws?.close();
  }

  const allLatencies = clients.flatMap((c) => c.latenciesMs).sort((a, b) => a - b);
  const p95 = allLatencies.length > 0 ? allLatencies[Math.floor(allLatencies.length * 0.95)] : 0;
  const p99 = allLatencies.length > 0 ? allLatencies[Math.floor(allLatencies.length * 0.99)] : 0;
  const maxLatency = allLatencies.length > 0 ? allLatencies[allLatencies.length - 1] : 0;
  const duplicateCount = clients.reduce((sum, c) => sum + c.duplicates, 0);

  const report = {
    executedAt: new Date().toISOString(),
    clientsTotal: clients.length,
    instancesObservedBehindNginx: [...instanceSeen],
    minDeliveredCount: Math.min(...clients.map((c) => c.seqs.length)),
    maxDeliveredCount: Math.max(...clients.map((c) => c.seqs.length)),
    duplicateCount,
    p95LatencyMs: p95,
    p99LatencyMs: p99,
    maxLatencyMs: maxLatency,
  };

  fs.mkdirSync(path.resolve('tests/load/results'), { recursive: true });
  fs.writeFileSync(
    path.resolve('tests/load/results/scale-load-report.json'),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));

  if (
    instanceSeen.size < 2 ||
    duplicateCount > 0 ||
    (maxLatency ?? 0) > 1000 ||
    report.minDeliveredCount === 0
  ) {
    process.exitCode = 1;
  }
}

void main();
