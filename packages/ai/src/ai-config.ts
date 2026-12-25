import {
  DEFAULT_GROQ_MODERATION_MODEL,
  DEFAULT_GROQ_QA_MODEL,
  DEFAULT_GROQ_SUMMARY_MODEL,
} from '@krikbuzz/shared';

export interface AiModerationConfig {
  apiKey: string | undefined;
  moderationModel: string;
  commentaryModel: string | undefined;
  qaModel: string;
  summaryModel: string;
  timeoutMs: number;
  maxRetries: number;
  maxConcurrency: number;
}

function parseIntBound(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!raw || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
}

export function loadAiConfigFromEnv(env: NodeJS.ProcessEnv = process.env): AiModerationConfig {
  const clean = (v: string | undefined): string | undefined => {
    if (!v) return undefined;
    const trimmed = v.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  };

  return {
    apiKey: clean(env['GROQ_API_KEY']),
    moderationModel: clean(env['GROQ_MODERATION_MODEL']) ?? DEFAULT_GROQ_MODERATION_MODEL,
    commentaryModel: clean(env['GROQ_COMMENTARY_MODEL']),
    qaModel: clean(env['GROQ_QA_MODEL']) ?? DEFAULT_GROQ_QA_MODEL,
    summaryModel: clean(env['GROQ_SUMMARY_MODEL']) ?? DEFAULT_GROQ_SUMMARY_MODEL,
    timeoutMs: parseIntBound(env['MODERATION_TIMEOUT_MS'], 4000, 200, 30_000),
    maxRetries: parseIntBound(env['MODERATION_MAX_RETRIES'], 1, 0, 5),
    maxConcurrency: parseIntBound(env['MODERATION_MAX_CONCURRENCY'], 10, 1, 100),
  };
}
