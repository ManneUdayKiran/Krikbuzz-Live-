import { loadAiConfigFromEnv } from '@krikbuzz/ai';
import { getEnv } from '../config/env.js';
import { GroqModerationProvider } from '../modules/moderation/groq-moderation.provider.js';
import { MULTILINGUAL_MODERATION_DATASET } from '../modules/moderation/moderation.eval-dataset.js';
import { normalizeTextForModeration } from '../modules/moderation/text-normalization.js';

async function runLiveEvaluation(): Promise<void> {
  getEnv();
  const config = loadAiConfigFromEnv();
  if (!config.apiKey) {
    console.log(
      'SKIPPED: GROQ_API_KEY is not configured. Live Groq moderation evaluation requires a valid server key.',
    );
    process.exit(0);
  }

  const provider = new GroqModerationProvider({
    apiKey: config.apiKey,
    model: config.moderationModel,
    timeoutMs: config.timeoutMs,
    maxRetries: config.maxRetries,
  });

  let passed = 0;
  let falsePositives = 0;
  let falseNegatives = 0;
  const latenciesMs: number[] = [];

  for (const item of MULTILINGUAL_MODERATION_DATASET) {
    const { normalizedText } = normalizeTextForModeration(item.text);
    const start = Date.now();
    try {
      const decision = await provider.classify({
        displayText: item.text,
        normalizedText,
      });
      const elapsed = Date.now() - start;
      latenciesMs.push(elapsed);

      const ok = decision.allowed === item.expectedAllowed;
      if (ok) {
        passed += 1;
      } else if (item.expectedAllowed && !decision.allowed) {
        falsePositives += 1;
      } else if (!item.expectedAllowed && decision.allowed) {
        falseNegatives += 1;
      }

      console.log(
        `[${ok ? 'PASS' : 'FAIL'}] ${item.id} (${item.language}) -> allowed=${decision.allowed} category=${decision.category} (${elapsed}ms)`,
      );
    } catch (error) {
      const elapsed = Date.now() - start;
      latenciesMs.push(elapsed);
      console.log(
        `[ERROR] ${item.id} (${item.language}) -> ${error instanceof Error ? error.message : String(error)} (${elapsed}ms)`,
      );
    }
  }

  const total = MULTILINGUAL_MODERATION_DATASET.length;
  const avgLatency =
    latenciesMs.length > 0
      ? (latenciesMs.reduce((a, b) => a + b, 0) / latenciesMs.length).toFixed(1)
      : '0';

  console.log('\n=== Live Groq Moderation Summary ===');
  console.log(`Model: ${config.moderationModel}`);
  console.log(`Total cases: ${total}, Passed: ${passed}, Failed: ${total - passed}`);
  console.log(`False Positives (harmless blocked): ${falsePositives}`);
  console.log(`False Negatives (abuse allowed): ${falseNegatives}`);
  console.log(`Average latency: ${avgLatency} ms`);
}

void runLiveEvaluation();
