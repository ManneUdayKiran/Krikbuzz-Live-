import fs from 'node:fs';
import path from 'node:path';
import type { BallEvent } from '@krikbuzz/shared';
import WebSocket from 'ws';

interface ClientTracker {
  clientIndex: number;
  ws: WebSocket | null;
  connected: boolean;
  connectError: string | null;
  receivedSeqs: number[];
  duplicates: number[];
  outOfOrderCount: number;
  latenciesMs: number[];
  seenSet: Set<number>;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) {
    return 0;
  }
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index]!;
}

function toHttpBaseUrl(wsUrl: string): string {
  const parsed = new URL(wsUrl);
  const protocol = parsed.protocol === 'wss:' ? 'https:' : 'http:';
  return `${protocol}//${parsed.host}`;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  return (await res.json()) as T;
}

async function main(): Promise<void> {
  const wsBaseUrl = process.env['WS_TEST_URL'] ?? 'ws://localhost:5000/ws';
  const matchId = process.env['WS_TEST_MATCH_ID'] ?? 'demo';
  const clientCount = Number.parseInt(process.env['WS_TEST_CLIENTS'] ?? '50', 10);
  const durationSeconds = Number.parseInt(process.env['WS_TEST_DURATION_SECONDS'] ?? '120', 10);
  const maxLatencyMs = Number.parseInt(process.env['WS_TEST_MAX_LATENCY_MS'] ?? '1000', 10);
  const minRequiredDeliveries = Number.parseInt(process.env['WS_TEST_MIN_DELIVERIES'] ?? '30', 10);

  const httpBase = process.env['WS_TEST_HTTP_URL'] ?? toHttpBaseUrl(wsBaseUrl);

  console.log(`Starting WebSocket 50-client load test against ${wsBaseUrl} (matchId=${matchId})`);

  const startSnapshot = await fetchJson<{ currentSeq: number }>(
    `${httpBase}/api/matches/${encodeURIComponent(matchId)}`,
  );
  const startWatermark = startSnapshot.currentSeq;

  const trackers: ClientTracker[] = Array.from({ length: clientCount }, (_, idx) => ({
    clientIndex: idx + 1,
    ws: null,
    connected: false,
    connectError: null,
    receivedSeqs: [],
    duplicates: [],
    outOfOrderCount: 0,
    latenciesMs: [],
    seenSet: new Set<number>(),
  }));

  await Promise.all(
    trackers.map(
      (tracker) =>
        new Promise<void>((resolve) => {
          const url = `${wsBaseUrl}?matchId=${encodeURIComponent(matchId)}&since=${startWatermark}`;
          const ws = new WebSocket(url);
          tracker.ws = ws;

          const timeout = setTimeout(() => {
            if (!tracker.connected) {
              tracker.connectError = 'Connection timeout';
              resolve();
            }
          }, 10_000);

          ws.once('open', () => {
            clearTimeout(timeout);
            tracker.connected = true;
            resolve();
          });

          ws.once('error', (err) => {
            clearTimeout(timeout);
            if (!tracker.connected) {
              tracker.connectError = err.message;
              resolve();
            }
          });

          ws.on('message', (data) => {
            const receivedAtMs = Date.now();
            let parsed: unknown;
            try {
              parsed = JSON.parse(data.toString('utf8'));
            } catch {
              return;
            }
            if (
              !parsed ||
              typeof parsed !== 'object' ||
              (parsed as { type?: unknown }).type !== 'ball'
            ) {
              return;
            }
            const ball = parsed as BallEvent;
            if (ball.seq <= startWatermark) {
              return;
            }

            if (tracker.seenSet.has(ball.seq)) {
              tracker.duplicates.push(ball.seq);
              return;
            }

            const prevSeq =
              tracker.receivedSeqs.length > 0
                ? tracker.receivedSeqs[tracker.receivedSeqs.length - 1]!
                : startWatermark;
            if (ball.seq < prevSeq) {
              tracker.outOfOrderCount += 1;
            }

            tracker.seenSet.add(ball.seq);
            tracker.receivedSeqs.push(ball.seq);

            const ballTimestampMs = Date.parse(ball.timestamp);
            if (Number.isFinite(ballTimestampMs)) {
              tracker.latenciesMs.push(Math.max(0, receivedAtMs - ballTimestampMs));
            }
          });
        }),
    ),
  );

  // Brief catch-up wait, then collect live deliveries across duration
  await new Promise((r) => setTimeout(r, durationSeconds * 1000));

  const endBallsResp = await fetchJson<{ balls: BallEvent[] }>(
    `${httpBase}/api/matches/${encodeURIComponent(matchId)}/balls?since=${startWatermark}`,
  );
  const expectedSeqs = endBallsResp.balls.map((b) => b.seq);

  // Bounded drain period for in-flight messages up to authoritative end watermark
  await new Promise((r) => setTimeout(r, 1500));

  for (const t of trackers) {
    t.ws?.close(1000, 'Load test finished');
  }

  let totalMissing = 0;
  let totalDuplicates = 0;
  let totalOutOfOrder = 0;
  const allLatencies: number[] = [];
  let slowestClient: { clientIndex: number; maxLatencyMs: number } = {
    clientIndex: 0,
    maxLatencyMs: 0,
  };

  for (const t of trackers) {
    for (const seq of expectedSeqs) {
      if (!t.seenSet.has(seq)) {
        totalMissing += 1;
      }
    }
    totalDuplicates += t.duplicates.length;
    totalOutOfOrder += t.outOfOrderCount;
    for (const lat of t.latenciesMs) {
      allLatencies.push(lat);
      if (lat > slowestClient.maxLatencyMs) {
        slowestClient = { clientIndex: t.clientIndex, maxLatencyMs: lat };
      }
    }
  }

  const sortedLat = [...allLatencies].sort((a, b) => a - b);
  const minLatencyMs = sortedLat[0] ?? 0;
  const maxMeasuredLatencyMs = sortedLat[sortedLat.length - 1] ?? 0;
  const avgLatencyMs =
    sortedLat.length > 0
      ? Number((sortedLat.reduce((acc, v) => acc + v, 0) / sortedLat.length).toFixed(2))
      : 0;
  const medianLatencyMs = percentile(sortedLat, 50);
  const p95LatencyMs = percentile(sortedLat, 95);
  const p99LatencyMs = percentile(sortedLat, 99);
  const exceedingLimitCount = sortedLat.filter((ms) => ms > maxLatencyMs).length;
  const connectedClients = trackers.filter((t) => t.connected).length;
  const totalReceivedMessages = trackers.reduce((sum, t) => sum + t.receivedSeqs.length, 0);

  const passed =
    connectedClients === clientCount &&
    expectedSeqs.length >= minRequiredDeliveries &&
    totalMissing === 0 &&
    totalDuplicates === 0 &&
    totalOutOfOrder === 0 &&
    exceedingLimitCount === 0;

  const summary = {
    timestamp: new Date().toISOString(),
    wsBaseUrl,
    matchId,
    configuredClients: clientCount,
    connectedClients,
    durationSeconds,
    startWatermark,
    expectedDeliveriesPerClient: expectedSeqs.length,
    totalExpectedMessages: expectedSeqs.length * clientCount,
    totalReceivedMessages,
    missingMessages: totalMissing,
    duplicateMessages: totalDuplicates,
    outOfOrderMessages: totalOutOfOrder,
    minLatencyMs,
    avgLatencyMs,
    medianLatencyMs,
    p95LatencyMs,
    p99LatencyMs,
    maxLatencyMs: maxMeasuredLatencyMs,
    messagesExceedingLimit: exceedingLimitCount,
    latencyThresholdMs: maxLatencyMs,
    slowestClient,
    passed,
  };

  const reportsDir = path.resolve(process.cwd(), 'reports');
  fs.mkdirSync(reportsDir, { recursive: true });
  fs.writeFileSync(path.join(reportsDir, 'ws-load-report.json'), JSON.stringify(summary, null, 2));

  const md = [
    '# WebSocket 50-Client Load Test Report',
    '',
    `- Timestamp: ${summary.timestamp}`,
    `- Target: ${summary.wsBaseUrl}?matchId=${summary.matchId}`,
    `- Result: **${summary.passed ? 'PASS' : 'FAIL'}**`,
    `- Clients Connected: ${summary.connectedClients}/${summary.configuredClients}`,
    `- Expected Deliveries per Client: ${summary.expectedDeliveriesPerClient} (min required: ${minRequiredDeliveries})`,
    `- Received / Expected Messages: ${summary.totalReceivedMessages} / ${summary.totalExpectedMessages}`,
    `- Missing: ${summary.missingMessages}, Duplicates: ${summary.duplicateMessages}, Out-of-Order: ${summary.outOfOrderMessages}`,
    `- Latency (ms): min=${minLatencyMs}, avg=${avgLatencyMs}, p50=${medianLatencyMs}, p95=${p95LatencyMs}, p99=${p99LatencyMs}, max=${maxMeasuredLatencyMs}`,
    `- Slowest Client: #${slowestClient.clientIndex} (${slowestClient.maxLatencyMs} ms)`,
  ].join('\n');

  fs.writeFileSync(path.join(reportsDir, 'ws-load-report.md'), `${md}\n`);
  console.log(md);

  if (!passed) {
    process.exitCode = 1;
  }
}

void main().catch((err) => {
  console.error('WebSocket load test failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
