import { z } from 'zod';

export const ALLOWED_COMMENTARY_PLACEHOLDERS = [
  '{batsman}',
  '{bowler}',
  '{fielder}',
  '{dismissedPlayer}',
  '{shotType}',
  '{shotDirection}',
  '{outcome}',
] as const;

export const structuredCommentaryOutputSchema = z
  .object({
    commentary: z
      .string({
        required_error: 'commentary field is required',
        invalid_type_error: 'commentary must be a string',
      })
      .trim()
      .min(3, 'commentary must not be empty'),
  })
  .strict();

export type StructuredCommentaryOutput = z.infer<typeof structuredCommentaryOutputSchema>;
