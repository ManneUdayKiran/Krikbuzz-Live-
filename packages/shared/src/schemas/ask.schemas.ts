import { z } from 'zod';
import {
  ASK_INTENTS,
  ASK_LANGUAGES,
  ASK_MAX_QUESTION_LENGTH,
  ASK_PRIVILEGED_FIELDS,
  ASK_SCOPES,
} from '../constants/index.js';

export const askIntentEnumSchema = z.enum(ASK_INTENTS);
export const askScopeEnumSchema = z.enum(ASK_SCOPES);
export const askLanguageEnumSchema = z.enum(ASK_LANGUAGES);

export const askConversationIdSchema = z
  .string()
  .trim()
  .uuid('conversationId must be a valid UUID')
  .optional();

export const askQuestionTextSchema = z
  .string({
    required_error: 'Question is required',
    invalid_type_error: 'Question must be a string',
  })
  .trim()
  .refine((val) => Array.from(val).length >= 1, 'Question cannot be empty')
  .refine(
    (val) => Array.from(val).length <= ASK_MAX_QUESTION_LENGTH,
    `Question must be at most ${ASK_MAX_QUESTION_LENGTH} characters`,
  )
  .refine((val) => !/[^\P{Cc}\n\r\t]/u.test(val), 'Question contains invalid control characters');

export const askQuestionRequestSchema = z
  .object({
    question: askQuestionTextSchema,
    conversationId: askConversationIdSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    for (const key of Object.keys(data)) {
      if ((ASK_PRIVILEGED_FIELDS as readonly string[]).includes(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `Field "${key}" is not allowed`,
        });
      }
    }
  });

export const askQueryOptionsSchema = z.object({
  includeEvidence: z
    .preprocess((val) => {
      if (typeof val === 'boolean') return val;
      if (typeof val === 'string') {
        const lower = val.trim().toLowerCase();
        if (lower === 'true' || lower === '1') return true;
        if (lower === 'false' || lower === '0' || lower === '') return false;
      }
      return val;
    }, z.boolean().optional())
    .default(false),
});
