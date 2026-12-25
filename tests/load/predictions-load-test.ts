import fs from 'node:fs';
import path from 'node:path';
import type { LeaderboardEvent } from '@krikbuzz/shared';
import WebSocket from 'ws';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<{ status: number; data: T }> {
  const res = await fetch(url, init);
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx]!;
}

async function main(): Promise<void> {
  const httpBase = process.env['PREDICTIONS_TEST_HTTP_URL'] ?? 'http://localhost:5000';
  const wsBase = process.env['PREDICTIONS_TEST_WS_URL'] ?? 'ws://localhost:5000/ws';
  const matchId = process.env['PREDICTIONS_TEST_MATCH_ID'] ?? 'demo';
  const userCount = Number.parseInt(process.env['PREDICTIONS_TEST_USERS'] ?? '50', 10);

  // Connect 50 WebSocket listeners first to measure live leaderboard fan-out under load
  const wsClients: Array<{ ws: WebSocket; leaderboardUpdates: LeaderboardEvent[] }> = [];
  await Promise.all(
    Array.from({ length: userCount }, async () => {
      const ws = new WebSocket(`${wsBase}?matchId=${encodeURIComponent(matchId)}&since=0`);
      const rec = { ws, leaderboardUpdates: [] as LeaderboardEvent[] };
      wsClients.push(rec);

      ws.on('message', (raw) => {
        try {
          const parsed = JSON.parse(raw.toString()) as { type?: string };
          if (parsed.type === 'leaderboard') {
            rec.leaderboardUpdates.push(parsed as LeaderboardEvent);
          }
        } catch {
          // Ignore malformed non-JSON frames
        }
      });

      await new Promise<void>((resolve, reject) => {
        ws.once('open', () => resolve());
        ws.once('error', (err) => reject(err));
      });
    }),
  );

  // Provision isolated test users via signup and check availability
  const tokens: string[] = [];
  const stamp = Date.now();
  for (let i = 0; i < userCount; i += 1) {
    const signupRes = await fetchJson<{ token?: string }>(`${httpBase}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `Load Fan ${i + 1}`,
        email: `predload_${stamp}_${i + 1}@example.com`,
        password: 'LoadTestPassword123!',
      }),
    });
    if (signupRes.status === 201 && signupRes.data.token) {
      tokens.push(signupRes.data.token);
    }
  }

  const avail = await fetchJson<{
    isOpen: boolean;
    innings: number | null;
    availableOver: number | null;
  }>(`${httpBase}/api/matches/${encodeURIComponent(matchId)}/predictions/available`);

  const latenciesMs: number[] = [];
  let acceptedCount = 0;
  let rejectedCount = 0;

  if (avail.data.isOpen && avail.data.innings && avail.data.availableOver) {
    const buckets = ['0-5', '6-10', '11+'] as const;
    await Promise.all(
      tokens.map(async (token, idx) => {
        const t0 = Date.now();
        const res = await fetchJson(
          `${httpBase}/api/matches/${encodeURIComponent(matchId)}/predictions`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              innings: avail.data.innings,
              over: avail.data.availableOver,
              bucket: buckets[idx % 3],
            }),
          },
        );
        latenciesMs.push(Date.now() - t0);
        if (res.status === 201) {
          acceptedCount += 1;
        } else {
          rejectedCount += 1;
        }
      }),
    );
  }

  for (const c of wsClients) {
    c.ws.close(1000, 'Load benchmark finished');
  }

  const sorted = [...latenciesMs].sort((a, b) => a - b);
  const avgLatencyMs =
    sorted.length > 0 ? Number((sorted.reduce((a, b) => a + b, 0) / sorted.length).toFixed(2)) : 0;

  const summary = {
    timestamp: new Date().toISOString(),
    wsConnected: wsClients.length,
    usersSignedUp: tokens.length,
    targetOver: avail.data.availableOver,
    acceptedPredictions: acceptedCount,
    rejectedPredictions: rejectedCount,
    avgApiLatencyMs: avgLatencyMs,
    p95ApiLatencyMs: percentile(sorted, 95),
    maxApiLatencyMs: sorted[sorted.length - 1] ?? 0,
  };

  const reportsDir = path.resolve(process.cwd(), 'reports');
  fs.mkdirSync(reportsDir, { recursive: true });
  fs.writeFileSync(
    path.join(reportsDir, 'predictions-load-report.json'),
    JSON.stringify(summary, null, 2),
  );
  console.log(JSON.stringify(summary, null, 2));
}

void main().catch((err) => {
  console.error('Prediction load test failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
