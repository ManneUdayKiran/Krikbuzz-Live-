import { spawnSync } from 'node:child_process';
import WebSocket from 'ws';

async function main(): Promise<void> {
  const nginxHttp = process.env['SCALED_HTTP_URL'] ?? 'http://localhost:8080';
  const nginxWs = process.env['SCALED_WS_URL'] ?? 'ws://localhost:8080/ws';
  const matchId = process.env['SCALE_MATCH_ID'] ?? 'demo';

  try {
    const check = await fetch(`${nginxHttp}/api/health`);
    if (!check.ok) {
      throw new Error(`HTTP ${check.status}`);
    }
  } catch (err) {
    console.error(
      `Scaled NGINX entrypoint (${nginxHttp}/api/health) unavailable (${err instanceof Error ? err.message : String(err)}). Run "npm run scale:up" first.`,
    );
    process.exitCode = 1;
    return;
  }

  const snapRes = await fetch(`${nginxHttp}/api/matches/${encodeURIComponent(matchId)}`);
  const snap = (await snapRes.json()) as { currentSeq: number };
  let lastSeq = snap.currentSeq;
  const seen = new Set<number>();

  const ws1 = new WebSocket(`${nginxWs}?matchId=${encodeURIComponent(matchId)}&since=${lastSeq}`);
  ws1.on('message', (data) => {
    try {
      const parsed = JSON.parse(data.toString('utf8')) as { type?: string; seq?: number };
      if (parsed.type === 'ball' && typeof parsed.seq === 'number') {
        seen.add(parsed.seq);
        if (parsed.seq > lastSeq) lastSeq = parsed.seq;
      }
    } catch {
      // ignore non-json
    }
  });

  await new Promise((r) => setTimeout(r, 6000));
  const seqBeforeFailover = lastSeq;

  console.log(`Stopping backend-a to verify failover at seq=${seqBeforeFailover}...`);
  const stopResult = spawnSync(
    'docker',
    ['compose', '-f', 'docker-compose.scaled.yml', 'stop', 'backend-a'],
    {
      stdio: 'inherit',
    },
  );
  if (stopResult.status !== 0) {
    ws1.close();
    console.error('Failed to stop backend-a container during failover test.');
    process.exitCode = 1;
    return;
  }

  ws1.close();
  await new Promise((r) => setTimeout(r, 5000));

  // Reconnect via NGINX (routes cleanly to healthy backend-b) and verify replay recovery
  const recovered: number[] = [];
  const ws2 = new WebSocket(
    `${nginxWs}?matchId=${encodeURIComponent(matchId)}&since=${seqBeforeFailover}`,
  );
  ws2.on('message', (data) => {
    try {
      const parsed = JSON.parse(data.toString('utf8')) as { type?: string; seq?: number };
      if (parsed.type === 'ball' && typeof parsed.seq === 'number') {
        recovered.push(parsed.seq);
      }
    } catch {
      // ignore
    }
  });

  await new Promise((r) => setTimeout(r, 7000));
  ws2.close();

  // Bring backend-a back cleanly
  spawnSync('docker', ['compose', '-f', 'docker-compose.scaled.yml', 'start', 'backend-a'], {
    stdio: 'inherit',
  });

  console.log(
    JSON.stringify(
      {
        seqBeforeFailover,
        recoveredCount: recovered.length,
        strictlyAscending: recovered.every((s, idx) => idx === 0 || s > recovered[idx - 1]!),
        firstRecovered: recovered[0] ?? null,
        lastRecovered: recovered[recovered.length - 1] ?? null,
      },
      null,
      2,
    ),
  );

  if (
    recovered.length === 0 ||
    recovered[0] !== seqBeforeFailover + 1 ||
    !recovered.every((s, idx) => idx === 0 || s > recovered[idx - 1]!)
  ) {
    process.exitCode = 1;
  }
}

void main();
