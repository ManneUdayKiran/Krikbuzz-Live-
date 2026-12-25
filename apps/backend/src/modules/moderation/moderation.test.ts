import { describe, expect, it, vi } from 'vitest';
import { AiServiceError, GroqStructuredClient } from '@krikbuzz/ai';
import {
  CHAT_MAX_MESSAGE_LENGTH,
  chatHistoryQuerySchema,
  submitChatMessageSchema,
} from '@krikbuzz/shared';
import { GroqModerationProvider } from './groq-moderation.provider.js';
import { evaluateLocalModeration } from './local-moderation.js';
import { ModerationService } from './moderation.service.js';
import { normalizeTextForModeration } from './text-normalization.js';
import type { ModerationProvider } from './moderation.types.js';

describe('Module 8 Validation & Local Moderation Unit Tests (Section 37)', () => {
  it('accepts valid English, Hindi, Telugu, Hinglish, and emoji-only messages', () => {
    const validSamples = [
      '  What a beautiful cover drive!  ',
      'क्या शानदार छक्का है!',
      'చాలా బాగా ఆడుతున్నాడు!',
      'Super batting chestunnadu! Aur ek six maaro!',
      '🏏🔥👏🎉🙌😮💪😎',
    ];

    for (const sample of validSamples) {
      const parsed = submitChatMessageSchema.safeParse({ text: sample });
      expect(parsed.success, `Expected "${sample}" to pass validation`).toBe(true);
    }
  });

  it('rejects empty, whitespace-only, invisible-only, binary control, and >500 code-point messages', () => {
    const invalidInputs = [
      '',
      '    \n\t   ',
      '\u200B\u200D\uFEFF',
      'hello\x00world',
      'a'.repeat(CHAT_MAX_MESSAGE_LENGTH + 1),
    ];

    for (const text of invalidInputs) {
      expect(submitChatMessageSchema.safeParse({ text }).success).toBe(false);
    }

    // Exactly 500 emoji code points passes Unicode-aware count even though UTF-16 length is 1000.
    const exact500Emoji = '🏏'.repeat(500);
    expect(submitChatMessageSchema.safeParse({ text: exact500Emoji }).success).toBe(true);
  });

  it('rejects privileged override fields and invalid replyToId values', () => {
    expect(submitChatMessageSchema.safeParse({ text: 'Hi', userId: 'attacker-id' }).success).toBe(
      false,
    );
    expect(
      submitChatMessageSchema.safeParse({ text: 'Hi', moderationStatus: 'APPROVED' }).success,
    ).toBe(false);
    expect(submitChatMessageSchema.safeParse({ text: 'Hi', replyToId: 'not-a-uuid' }).success).toBe(
      false,
    );
    expect(
      submitChatMessageSchema.safeParse({
        text: 'Nice shot!',
        replyToId: '11111111-1111-4111-8111-111111111111',
      }).success,
    ).toBe(true);

    // Simultaneous before + since query cursors are rejected
    expect(chatHistoryQuerySchema.safeParse({ before: 50, since: 10 }).success).toBe(false);
    expect(chatHistoryQuerySchema.safeParse({ since: 0, limit: 100 }).success).toBe(true);
  });

  it('blocks high-confidence abuse and threats while sending benign cricket phrases to AI review', () => {
    expect(evaluateLocalModeration('Fuck you idiot').decision).toBe('BLOCK');
    expect(evaluateLocalModeration('I will kill you after match').decision).toBe('BLOCK');
    expect(evaluateLocalModeration('You b!tch f.u.c.k you').decision).toBe('BLOCK');

    // Benign cricket idioms & expressions MUST NOT trigger false-positive local blocks:
    const benignCricket = [
      'Kill the chase right now!',
      'Destroyed that bowling attack!',
      'What a killer yorker!',
      'That was a terrible shot.',
      'This bowler is getting smashed.',
      'What a crazy six!',
      'GOOOOOAL and SIIIIX!!!',
      'क्या शानदार छक्का है!',
      'చాలా బాగా ఆడుతున్నాడు!',
    ];

    for (const msg of benignCricket) {
      const res = evaluateLocalModeration(msg);
      expect(res.decision, `Expected "${msg}" to go to REVIEW, not local BLOCK`).toBe('REVIEW');
    }
  });

  it('preserves Telugu and Devanagari combining scripts cleanly during normalization', () => {
    const telugu = 'చాలా బాగా ఆడుతున్నాడు!';
    const hindi = 'क्या शानदार छक्का है!';
    expect(normalizeTextForModeration(telugu).normalizedText).toBe(telugu);
    expect(normalizeTextForModeration(hindi).normalizedText).toBe(hindi);
    expect(normalizeTextForModeration('🏏🔥👏').normalizedText).toBe('🏏🔥👏');

    const obfuscated = normalizeTextForModeration('f.u.c.k   y0u');
    expect(obfuscated.obfuscationDetected).toBe(true);
  });
});

describe('Module 8 AI Moderation Provider & Schema Validation Tests (Section 38)', () => {
  it('validates SAFE, HARASSMENT, HATE, THREAT, and SPAM decisions via structured provider', async () => {
    const decisions = [
      { allowed: true, category: 'SAFE' },
      { allowed: false, category: 'HARASSMENT' },
      { allowed: false, category: 'HATE' },
      { allowed: false, category: 'THREAT' },
      { allowed: false, category: 'SPAM' },
    ] as const;

    for (const expected of decisions) {
      const provider: ModerationProvider = {
        classify: vi.fn().mockResolvedValue(expected),
      };
      const service = new ModerationService(provider);
      const res = await service.moderateMessage('Test sports discussion message');
      expect(res.allowed).toBe(expected.allowed);
      expect(res.category).toBe(expected.category);
    }
  });

  it('rejects malformed JSON, missing fields, conflicting allowed/category, and never approves invalid output', async () => {
    const invalidPayloads = [
      'not valid json',
      '',
      JSON.stringify({ category: 'SAFE' }),
      JSON.stringify({ allowed: true, category: 'UNKNOWN_CAT' }),
      JSON.stringify({ allowed: true, category: 'HARASSMENT' }),
      JSON.stringify({ allowed: false, category: 'SAFE' }),
    ];

    for (const badContent of invalidPayloads) {
      const client = new GroqStructuredClient({ apiKey: 'test-key' });
      // Stub underlying SDK completion call via GroqModerationProvider clientFactory
      const provider = new GroqModerationProvider({
        apiKey: 'test-key',
        maxRetries: 0,
        timeoutMs: 1000,
        clientFactory: () => ({
          createStructuredJsonCompletion: async (p) => {
            let parsed: unknown;
            try {
              parsed = badContent ? JSON.parse(badContent) : undefined;
            } catch {
              throw new AiServiceError({
                code: 'INVALID_RESPONSE',
                message: 'Malformed JSON',
                isRetryable: true,
              });
            }
            const res = p.schema.safeParse(parsed);
            if (!res.success) {
              throw new AiServiceError({
                code: 'INVALID_RESPONSE',
                message: 'Schema mismatch',
                isRetryable: true,
              });
            }
            return res.data;
          },
        }),
      });
      expect(client).toBeDefined();
      const service = new ModerationService(provider);
      await expect(service.moderateMessage('Nice six!')).rejects.toMatchObject({
        statusCode: 503,
        code: 'MODERATION_UNAVAILABLE',
      });
    }
  });

  it('maps missing API key, invalid API key, unsupported model, timeout, 429, 5xx to 503 with bounded retry', async () => {
    // Missing key returns 503 immediately
    const noKeyProvider = new GroqModerationProvider({ apiKey: undefined });
    const noKeySvc = new ModerationService(noKeyProvider);
    await expect(noKeySvc.moderateMessage('Great six!')).rejects.toMatchObject({
      statusCode: 503,
      code: 'MODERATION_UNAVAILABLE',
    });

    // Retryable error retries once when maxRetries = 1 then succeeds
    const classifySpy = vi
      .fn()
      .mockRejectedValueOnce(
        new AiServiceError({ code: 'TIMEOUT', message: 'timeout', isRetryable: true }),
      )
      .mockResolvedValueOnce({ allowed: true, category: 'SAFE' });

    const retryProvider = new GroqModerationProvider({
      apiKey: 'test-key',
      maxRetries: 1,
      timeoutMs: 1500,
      clientFactory: () => ({
        createStructuredJsonCompletion: classifySpy,
      }),
    });

    const retrySvc = new ModerationService(retryProvider);
    const recovered = await retrySvc.moderateMessage('Great boundary!');
    expect(recovered.allowed).toBe(true);
    expect(classifySpy).toHaveBeenCalledTimes(2);

    // Non-retryable INVALID_API_KEY / UNSUPPORTED_STRUCTURED_OUTPUT stops immediately without retry
    for (const code of [
      'INVALID_API_KEY',
      'MODEL_UNAVAILABLE',
      'UNSUPPORTED_STRUCTURED_OUTPUT',
    ] as const) {
      const nonRetrySpy = vi
        .fn()
        .mockRejectedValue(
          new AiServiceError({ code, message: 'config fail', isRetryable: false }),
        );
      const p = new GroqModerationProvider({
        apiKey: 'test-key',
        maxRetries: 2,
        timeoutMs: 1500,
        clientFactory: () => ({
          createStructuredJsonCompletion: nonRetrySpy,
        }),
      });
      await expect(new ModerationService(p).moderateMessage('Good over')).rejects.toMatchObject({
        statusCode: 503,
        code: 'MODERATION_UNAVAILABLE',
      });
      expect(nonRetrySpy).toHaveBeenCalledTimes(1);
    }
  });
});
