import WebSocket from 'ws';

const API_BASE = process.env['API_BASE_URL'] ?? 'http://127.0.0.1:5000/api';
const WS_URL = process.env['WS_URL'] ?? 'ws://127.0.0.1:5000/ws?matchId=demo&since=0';
const CONCURRENCY = Math.max(1, Number(process.env['ASK_LOAD_CONCURRENCY'] ?? 15));

async function probeApiAndWsLoad(): Promise<void> {
  const healthRes = await fetch(`${API_BASE}/health`).catch(() => null);
  if (!healthRes || !healthRes.ok) {
    console.log(
      `SKIPPED: Backend server unreachable at ${API_BASE}; live load benchmark requires running stack.`,
    );
    return;
  }

  const questions = [
    'Who is the top scorer?',
    'What is the current score?',
    'How many sixes have been hit?',
    'What happened in the last over?',
    'Who is currently bowling?',
  ];

  // Open 10 WS observers to confirm ball delivery cadence stays sub-1s while Ask runs
  const wsLatencies: number[] = [];
  const sockets: WebSocket[] = [];
  for (let i = 0; i < 10; i++) {
    const ws = new WebSocket(WS_URL);
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; timestamp?: string };
        if (msg.type === 'ball' && msg.timestamp) {
          wsLatencies.push(Math.max(0, Date.now() - Date.parse(msg.timestamp)));
        }
      } catch {
        // ignore non-json
      }
    });
    sockets.push(ws);
  }

  const askLatencies: number[] = [];
  let okCount = 0;
  let rateLimited = 0;

  await Promise.all(
    Array.from({ length: CONCURRENCY }, async (_, idx) => {
      const q = questions[idx % questions.length]!;
      const t0 = Date.now();
      const res = await fetch(`${API_BASE}/matches/demo/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q }),
      });
      const dt = Date.now() - t0;
      askLatencies.push(dt);
      if (res.status === 200) okCount += 1;
      else if (res.status === 429) rateLimited += 1;
    }),
  );

  for (const ws of sockets) {
    ws.close();
  }

  askLatencies.sort((a, b) => a - b);
  const avgAsk = Math.round(askLatencies.reduce((s, v) => s + v, 0) / askLatencies.length);
  const p95Ask =
    askLatencies[Math.min(askLatencies.length - 1, Math.floor(askLatencies.length * 0.95))] ?? 0;

  console.log(
    JSON.stringify(
      {
        concurrency: CONCURRENCY,
        okCount,
        rateLimited,
        avgAskMs: avgAsk,
        p95AskMs: p95Ask,
        wsLiveBallSamples: wsLatencies.length,
        maxObservedWsBallLatencyMs: wsLatencies.length > 0 ? Math.max(...wsLatencies) : null,
      },
      null,
      2,
    ),
  );
}

probeApiAndWsLoad().catch((err) => {
  console.error(err);
  process.exit(1);
});
