import { disconnectDatabase, findDeliveriesNeedingCommentaryRecovery } from '@krikbuzz/database';
import { workerEnv, workerLogger } from '../config/env.js';
import { CommentaryQueueManager } from '../queues/commentary.queue.js';

function parseCliArgs(argv: string[]): {
  matchId: string | undefined;
  limit: number;
  dryRun: boolean;
} {
  let matchId: string | undefined;
  let limit = 100;
  let dryRun = false;

  for (const arg of argv) {
    if (arg.startsWith('--matchId=')) {
      matchId = arg.slice('--matchId='.length).trim() || undefined;
    } else if (arg.startsWith('--limit=')) {
      const parsed = Number(arg.slice('--limit='.length));
      if (Number.isInteger(parsed) && parsed > 0) {
        limit = Math.min(parsed, 500);
      }
    } else if (arg === '--dry-run') {
      dryRun = true;
    }
  }

  return { matchId, limit, dryRun };
}

async function main(): Promise<void> {
  const { matchId, limit, dryRun } = parseCliArgs(process.argv.slice(2));

  try {
    const candidates = await findDeliveriesNeedingCommentaryRecovery({
      matchId,
      limit,
      includeFallback: true,
      prioritizeRecentFirst: false,
      matureAgeMs: 5_000,
    });

    if (dryRun) {
      console.log(
        JSON.stringify(
          {
            dryRun: true,
            matchId: matchId ?? 'ALL',
            candidateCount: candidates.length,
            sampleSeqs: candidates.slice(0, 10).map((c) => c.seq),
          },
          null,
          2,
        ),
      );
      return;
    }

    if (!workerEnv.REDIS_URL) {
      throw new Error('REDIS_URL is required to enqueue backfill commentary jobs.');
    }

    const queue = new CommentaryQueueManager({
      redisUrl: workerEnv.REDIS_URL,
      attempts: workerEnv.COMMENTARY_JOB_ATTEMPTS,
      backoffMs: workerEnv.COMMENTARY_BACKOFF_MS,
      logger: workerLogger,
    });

    try {
      let enqueued = 0;
      const revisionBase = Math.floor(Date.now() / 1000);
      for (const ball of candidates) {
        await queue.enqueueDelivery({
          ballId: ball.id,
          matchId: ball.matchId,
          seq: ball.seq,
          revision: revisionBase,
          priority: 15, // Always lower priority than fresh live deliveries (priority 1)
          allowFallbackUpgrade: ball.commentaryStatus === 'FALLBACK',
        });
        enqueued += 1;
      }

      console.log(
        JSON.stringify(
          {
            dryRun: false,
            matchId: matchId ?? 'ALL',
            enqueuedCount: enqueued,
          },
          null,
          2,
        ),
      );
    } finally {
      await queue.close();
    }
  } finally {
    await disconnectDatabase();
  }
}

void main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
