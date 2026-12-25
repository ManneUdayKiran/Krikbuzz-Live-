import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';

const BACKEND_BASE = process.env['BACKEND_URL'] ?? 'http://localhost:5000';
const WS_BASE = BACKEND_BASE.replace(/^http/, 'ws') + '/ws';
const CLIENT_COUNT = Number(process.env['CHAT_LOAD_CLIENTS'] ?? 50);

interface AuthenticatedFan {
  email: string;
  token: string;
}

async function signupOrLogin(index: number): Promise<AuthenticatedFan> {
  const email = `chatload-${index}-${Date.now()}@example.com`;
  const password = 'KrikbuzzLoadPassword123!';
  const signupRes = await fetch(`${BACKEND_BASE}/api/auth/signup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: `Chat Fan ${index}`, email, password }),
  });
  if (!signupRes.ok) {
    throw new Error(`Signup failed (${signupRes.status})`);
  }
  const body = (await signupRes.json()) as { token: string };
  return { email, token: body.token };
}

async function main() {
  console.log(
    `Starting Module 8 chat load test against ${BACKEND_BASE} (${CLIENT_COUNT} WS clients)`,
  );
  const fans = await Promise.all(Array.from({ length: 10 }, (_, i) => signupOrLogin(i)));

  let ballEvents = 0;
  let maxBallLagMs = 0;
  const receivedChatIds = new Set<string>();

  const sockets = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, () => {
      return new Promise<WebSocket>((resolve, reject) => {
        const ws = new WebSocket(`${WS_BASE}?matchId=demo&since=0`);
        ws.on('open', () => resolve(ws));
        ws.on('error', reject);
        ws.on('message', (raw) => {
          const parsed = JSON.parse(raw.toString()) as Record<string, unknown>;
          if (parsed['type'] === 'ball' && typeof parsed['timestamp'] === 'string') {
            ballEvents += 1;
            const lag = Date.now() - Date.parse(parsed['timestamp']);
            if (lag > maxBallLagMs) {
              maxBallLagMs = lag;
            }
          } else if (parsed['type'] === 'chat') {
            const msg = parsed['message'] as { id?: string } | undefined;
            if (msg?.id) {
              receivedChatIds.add(msg.id);
            }
          }
        });
      });
    }),
  );

  let approved = 0;
  let rateLimited = 0;
  let errors = 0;

  await Promise.all(
    fans.map(async (fan, idx) => {
      for (let i = 0; i < 4; i += 1) {
        const res = await fetch(`${BACKEND_BASE}/api/matches/demo/chat`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            Authorization: `Bearer ${fan.token}`,
          },
          body: JSON.stringify({
            text: `Load test cheer #${i + 1} from fan ${idx}`,
            clientMessageId: randomUUID(),
          }),
        });
        if (res.status === 201) approved += 1;
        else if (res.status === 429) rateLimited += 1;
        else errors += 1;
      }
    }),
  );

  await new Promise((r) => setTimeout(r, 1500));
  for (const ws of sockets) {
    ws.close();
  }

  console.log('=== Module 8 Chat Load Results ===');
  console.log({
    approved,
    rateLimited,
    errors,
    uniqueBroadcastChatIds: receivedChatIds.size,
    observedBallEvents: ballEvents,
    maxBallLagMs,
  });
}

void main();
