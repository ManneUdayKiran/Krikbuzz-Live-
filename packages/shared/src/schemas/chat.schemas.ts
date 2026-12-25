import { z } from 'zod';
import {
  CHAT_HISTORY_DEFAULT_LIMIT,
  CHAT_HISTORY_MAX_LIMIT,
  CHAT_MAX_MESSAGE_LENGTH,
  CHAT_PRIVILEGED_FIELDS,
} from '../constants/index.js';

/**
 * Strips invisible formatting characters (Cf), zero-width joiners/spaces, and ASCII control chars
 * (preserving normal spaces/tabs/newlines) to verify whether a message has visible content.
 */
const INVISIBLE_ONLY_STRIP_RE = /[\p{Cf}\p{Cc}\s\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/gu;

function containsBinaryControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    // Reject ASCII control characters other than tab (9), LF (10), and CR (13), plus DEL (127).
    if ((code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127) {
      return true;
    }
  }
  return false;
}

export function countUnicodeCodePoints(value: string): number {
  return Array.from(value).length;
}

export function normalizeDisplayChatText(rawText: string): string {
  return rawText.replace(/\r\n?/g, '\n').trim();
}

export function hasVisibleChatContent(text: string): boolean {
  return text.replace(INVISIBLE_ONLY_STRIP_RE, '').length > 0;
}

export const submitChatMessageSchema = z
  .object({
    text: z
      .string({
        required_error: 'Message text is required',
        invalid_type_error: 'Message text must be a string',
      })
      .superRefine((raw, ctx) => {
        if (containsBinaryControlChars(raw)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Message contains unsupported control characters',
          });
          return;
        }

        const normalized = normalizeDisplayChatText(raw);
        if (normalized.length === 0 || !hasVisibleChatContent(normalized)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Message must contain at least one visible character',
          });
          return;
        }

        if (countUnicodeCodePoints(normalized) > CHAT_MAX_MESSAGE_LENGTH) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Message cannot exceed ${CHAT_MAX_MESSAGE_LENGTH} characters`,
          });
        }
      })
      .transform((raw) => normalizeDisplayChatText(raw)),
    replyToId: z.string().uuid('replyToId must be a valid message UUID').optional(),
    clientMessageId: z
      .string()
      .trim()
      .min(1, 'clientMessageId must not be empty')
      .max(64, 'clientMessageId cannot exceed 64 characters')
      .regex(/^[a-zA-Z0-9_-]+$/, 'clientMessageId contains invalid characters')
      .optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    const rawKeys = Object.keys(val);
    for (const forbidden of CHAT_PRIVILEGED_FIELDS) {
      if (rawKeys.includes(forbidden)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Field "${forbidden}" is not allowed in chat submission requests`,
        });
      }
    }
  });

const nonNegativeIntQuerySchema = z.preprocess((value) => {
  if (typeof value === 'string' && value.trim() !== '' && /^\d+$/.test(value.trim())) {
    return Number(value.trim());
  }
  return value;
}, z.number().int().min(0).max(Number.MAX_SAFE_INTEGER));

const positiveIntQuerySchema = z.preprocess((value) => {
  if (typeof value === 'string' && value.trim() !== '' && /^\d+$/.test(value.trim())) {
    return Number(value.trim());
  }
  return value;
}, z.number().int().min(1).max(Number.MAX_SAFE_INTEGER));

export const chatHistoryQuerySchema = z
  .object({
    before: positiveIntQuerySchema.optional(),
    since: nonNegativeIntQuerySchema.optional(),
    limit: z.coerce
      .number()
      .int()
      .min(1, 'limit must be at least 1')
      .max(CHAT_HISTORY_MAX_LIMIT, `limit cannot exceed ${CHAT_HISTORY_MAX_LIMIT}`)
      .default(CHAT_HISTORY_DEFAULT_LIMIT),
  })
  .superRefine((data, ctx) => {
    if (data.before !== undefined && data.since !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Cannot specify both "before" and "since" query cursors simultaneously',
      });
    }
  });

export type SubmitChatMessageInput = z.infer<typeof submitChatMessageSchema>;
export type ChatHistoryQueryInput = z.infer<typeof chatHistoryQuerySchema>;
