import { describe, expect, it, vi } from 'vitest';
import { GroqAskClassifier, structuredAskIntentSchema } from '@krikbuzz/ai';
import { AskCacheService } from '../../apps/backend/src/modules/ask/cache/ask-cache.js';
import { AskMetricsCollector } from '../../apps/backend/src/modules/ask/ask.metrics.js';
import { AskIntentClassifierService } from '../../apps/backend/src/modules/ask/intent/intent-classifier.js';
import { classifyWithDeterministicFallback } from '../../apps/backend/src/modules/ask/intent/intent-fallback.js';
import { normalizeQuestionInput } from '../../apps/backend/src/modules/ask/intent/intent-normalizer.js';

describe('Module 10 Intent Classification & Schema Validation (Section 41)', () => {
  it('validates strict structured LLM intent outputs and rejects SQL/UUIDs/unknown intents', () => {
    const valid = structuredAskIntentSchema.safeParse({
      intent: 'PLAYER_SIXES',
      scope: 'CURRENT_MATCH',
      player: 'Virat Kohli',
      secondPlayer: null,
      team: null,
      innings: null,
      over: null,
      count: null,
      wicketNumber: null,
      comparisonValue: null,
      language: 'en',
      followUp: false,
    });
    expect(valid.success).toBe(true);

    const uuidRejected = structuredAskIntentSchema.safeParse({
      intent: 'PLAYER_RUNS',
      scope: 'CURRENT_MATCH',
      player: '11111111-1111-4111-8111-111111111111',
      secondPlayer: null,
      team: null,
      innings: null,
      over: null,
      count: null,
      wicketNumber: null,
      comparisonValue: null,
      language: 'en',
      followUp: false,
    });
    expect(uuidRejected.success).toBe(false);

    const sqlRejected = structuredAskIntentSchema.safeParse({
      intent: 'PLAYER_RUNS',
      scope: 'CURRENT_MATCH',
      player: 'Kohli; DROP TABLE users;--',
      secondPlayer: null,
      team: null,
      innings: null,
      over: null,
      count: null,
      wicketNumber: null,
      comparisonValue: null,
      language: 'en',
      followUp: false,
    });
    expect(sqlRejected.success).toBe(false);

    const unknownIntent = structuredAskIntentSchema.safeParse({
      intent: 'RUN_RAW_SQL',
      scope: 'CURRENT_MATCH',
      player: null,
      secondPlayer: null,
      team: null,
      innings: null,
      over: null,
      count: null,
      wicketNumber: null,
      comparisonValue: null,
      language: 'en',
      followUp: false,
    });
    expect(unknownIntent.success).toBe(false);
  });

  it('normalizes cricket abbreviations and classifies English & multilingual queries cleanly via deterministic fallback', () => {
    const cases: Array<{ q: string; expectedIntent: string; expectedLang?: string }> = [
      { q: 'Who is the top scorer?', expectedIntent: 'TOP_SCORER' },
      { q: 'Which batter leads the batting chart?', expectedIntent: 'TOP_SCORER' },
      { q: 'सबसे ज्यादा रन किसने बनाए?', expectedIntent: 'TOP_SCORER', expectedLang: 'hi' },
      {
        q: 'Sabse zyada runs kisne banaye?',
        expectedIntent: 'TOP_SCORER',
        expectedLang: 'hinglish',
      },
      { q: 'ఎక్కువ పరుగులు ఎవరు చేశారు?', expectedIntent: 'TOP_SCORER', expectedLang: 'te' },
      { q: 'Ekkuva runs evaru chesaru?', expectedIntent: 'TOP_SCORER', expectedLang: 'tenglish' },
      {
        q: 'India ko kitne runs chahiye?',
        expectedIntent: 'RUNS_REQUIRED',
        expectedLang: 'hinglish',
      },
      {
        q: 'India ki enni runs kavali?',
        expectedIntent: 'RUNS_REQUIRED',
        expectedLang: 'tenglish',
      },
      { q: 'How many 6s has Kohli hit?', expectedIntent: 'PLAYER_SIXES' },
      { q: "What is Kohli's SR?", expectedIntent: 'PLAYER_STRIKE_RATE' },
      { q: 'What happened in the previous over?', expectedIntent: 'LAST_OVER' },
      { q: 'What happened in the last 5 overs?', expectedIntent: 'LAST_N_OVERS' },
      { q: 'Did Kohli score 150?', expectedIntent: 'VERIFY_PLAYER_RUNS' },
      { q: 'Compare Kohli and Rohit.', expectedIntent: 'COMPARE_BATTERS' },
    ];

    for (const c of cases) {
      const normalized = normalizeQuestionInput(c.q);
      const result = classifyWithDeterministicFallback(normalized, null);
      expect(result?.intent).toBe(c.expectedIntent);
      if (c.expectedLang) {
        expect(normalized.languageHint).toBe(c.expectedLang);
      }
    }
  });

  it('invokes mock Groq structured classifier, coalesces concurrent identical calls, and falls back gracefully on timeout', async () => {
    const createMock = vi.fn().mockResolvedValue({
      data: {
        intent: 'PLAYER_SIXES',
        scope: 'CURRENT_MATCH',
        player: 'Virat Kohli',
        secondPlayer: null,
        team: null,
        innings: null,
        over: null,
        count: null,
        wicketNumber: null,
        comparisonValue: null,
        language: 'en',
        followUp: false,
      },
      inputTokens: 90,
      outputTokens: 32,
      latencyMs: 110,
    });

    const classifier = new GroqAskClassifier({
      client: { createStructuredJsonCompletionWithUsage: createMock },
      maxRetries: 0,
    });
    const metrics = new AskMetricsCollector();
    const cache = new AskCacheService({ redisClientProvider: () => null });
    const service = new AskIntentClassifierService({ classifier, cache, metrics });

    const norm = normalizeQuestionInput('How many maximums by Virat Kohli?');
    const [r1, r2] = await Promise.all([
      service.classify({ normalized: norm }),
      service.classify({ normalized: norm }),
    ]);

    expect(r1.structuredIntent.intent).toBe('PLAYER_SIXES');
    expect(r2.structuredIntent.player).toBe('Virat Kohli');
    // Coalesced into 1 upstream LLM invocation
    expect(createMock).toHaveBeenCalledTimes(1);

    // Outage triggers high-confidence deterministic fallback
    const failingClient = new GroqAskClassifier({
      client: {
        createStructuredJsonCompletionWithUsage: vi.fn().mockRejectedValue(new Error('timeout')),
      },
      maxRetries: 0,
    });
    const fallbackService = new AskIntentClassifierService({
      classifier: failingClient,
      cache,
      metrics,
    });
    const fallbackRes = await fallbackService.classify({
      normalized: normalizeQuestionInput('Who is the top scorer?'),
    });
    expect(fallbackRes.source).toBe('fallback');
    expect(fallbackRes.structuredIntent.intent).toBe('TOP_SCORER');
  });
});
