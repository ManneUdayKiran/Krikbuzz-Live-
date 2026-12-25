import WebSocket from 'ws';

const BACKEND_URL = process.env['BACKEND_URL'] ?? 'http://localhost:5000';
const WS_URL = BACKEND_URL.replace(/^http/, 'ws') + '/ws';
const CLIENTS = Number(process.env['COMMENTARY_LOAD_CLIENTS'] ?? 50);
const DURATION_MS = Number(process.env['COMMENTARY_LOAD_DURATION_MS'] ?? 15_000);

async function main(): Promise<void> {
  console.log(
    `Starting Module 9 commentary non-blocking load test (${CLIENTS} clients, ${DURATION_MS}ms)`,
  );

  const ballLagsMs: number[] = [];
  const ballSeqs: number[] = [];
  const commentaryEvents = new Set<string>();

  const sockets = await Promise.all(
    Array.from({ length: CLIENTS }, () => {
      return new Promise<WebSocket>((resolve, reject) => {
        const ws = new WebSocket(`${WS_URL}?matchId=demo&since=0`);
        ws.on('open', () => resolve(ws));
        ws.on('error', reject);
        ws.on('message', (raw) => {
          const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
          if (msg['type'] === 'ball' && typeof msg['timestamp'] === 'string') {
            ballLagsMs.push(Date.now() - Date.parse(msg['timestamp']));
            if (typeof msg['seq'] === 'number') {
              ballSeqs.push(msg['seq']);
            }
          } else if (msg['type'] === 'commentary') {
            commentaryEvents.add(`${msg['seq']}:${msg['version'] ?? 1}`);
          }
        });
      });
    }),
  );

  await new Promise((r) => setTimeout(r, DURATION_MS));
  for (const ws of sockets) {
    ws.close();
  }

  const maxBallLagMs = ballLagsMs.length > 0 ? Math.max(...ballLagsMs) : 0;
  console.log('=== Module 9 Non-Blocking Delivery Summary ===');
  console.log({
    clientsConnected: CLIENTS,
    observedBallFrames: ballSeqs.length,
    uniqueCommentaryUpdates: commentaryEvents.size,
    maxBallLagMs,
    within1000msTarget: maxBallLagMs <= 1000,
  });
}

void main();
