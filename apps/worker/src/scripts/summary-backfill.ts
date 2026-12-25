import { GroundedSummaryGenerator } from '@krikbuzz/ai';
import { disconnectDatabase, findCompletedInningsNeedingSummaryRecovery } from '@krikbuzz/database';
import { workerEnv, workerLogger } from '../config/env.js';
import { SummaryJobProcessor } from '../processors/summary.processor.js';
import { ProviderCapacityService } from '../services/provider-capacity.service.js';
import { SummaryMetricsService } from '../services/summary-metrics.service.js';

function parseCliArgs(argv: string[]): {
  matchId?: string;
  limit: number;
  dryRun: boolean;
} {
  let matchId: string | undefined;
  let limit = 5;
  let dryRun = false;

  for (const arg of argv) {
    if (arg.startsWith('--matchId=')) {
      matchId = arg.slice('--matchId='.length).trim() || undefined;
    } else if (arg.startsWith('--limit=')) {
      const parsed = Number(arg.slice('--limit='.length));
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 100) {
        limit = parsed;
      }
    } else if (arg === '--dry-run') {
      dryRun = true;
    }
  }

  return { matchId, limit, dryRun };
}

async function main() {
  const { matchId, limit, dryRun } = parseCliArgs(process.argv.slice(2));
  const candidates = await findCompletedInningsNeedingSummaryRecovery({
    matchId,
    limit,
    includeFallback: true,
  });

  console.log(`Found ${candidates.length} completed innings eligible for summary backfill.`);
  if (dryRun) {
    console.log(JSON.stringify({ dryRun: true, candidates }, null, 2));
    return;
  }

  const generator = new GroundedSummaryGenerator({
    apiKey: workerEnv.GROQ_API_KEY,
    model: workerEnv.GROQ_SUMMARY_MODEL,
    timeoutMs: workerEnv.SUMMARY_PROVIDER_TIMEOUT_MS,
    maxOutputTokens: workerEnv.SUMMARY_MAX_OUTPUT_TOKENS,
  });

  const processor = new SummaryJobProcessor({
    generator,
    capacity: new ProviderCapacityService({ failureThreshold: 5, cooldownMs: 30_000 }),
    metrics: new SummaryMetricsService(),
    logger: workerLogger,
  });

  let processed = 0;
  for (const item of candidates) {
    const outcome = await processor.processJob({
      data: {
        inningsId: item.inningsId,
        matchId: item.matchId,
        cycle: item.cycleNumber,
        innings: item.inningsNumber,
        allowUpgradeFallback: item.currentStatus === 'FALLBACK',
      },
      attemptsMade: 0,
      maxAttempts: 1,
    });
    processed += 1;
    console.log(
      `Processed innings=${item.inningsId} (cycle=${item.cycleNumber}, inn=${item.inningsNumber}) -> ${outcome}`,
    );
  }
  console.log(`Backfill completed (${processed} processed).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
