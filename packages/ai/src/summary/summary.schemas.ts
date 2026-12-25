import { z } from 'zod';

const DISALLOWED_MARKUP_RE = /<\/?[a-z][^>]*>|```|javascript:|\bhttps?:\/\//i;

export const summaryHighlightItemSchema = z
  .object({
    candidateId: z.string().trim().min(1),
    text: z
      .string()
      .trim()
      .min(8, 'Highlight text is too short')
      .max(220, 'Highlight text exceeds 220 characters')
      .refine((v) => !v.includes('\n'), 'Highlight must be a single concise line')
      .refine(
        (v) => !DISALLOWED_MARKUP_RE.test(v),
        'Disallowed HTML, markdown, or URL in highlight',
      ),
  })
  .strict();

export const structuredInningsSummarySchema = z
  .object({
    summary: z
      .string()
      .trim()
      .min(15, 'Summary text is too short')
      .max(360, 'Summary exceeds 360 characters')
      .refine((v) => !DISALLOWED_MARKUP_RE.test(v), 'Disallowed HTML, markdown, or URL in summary'),
    highlights: z
      .array(summaryHighlightItemSchema)
      .length(3, 'Innings summary must contain exactly three highlights'),
  })
  .strict()
  .superRefine((val, ctx) => {
    const ids = new Set<string>();
    const texts = new Set<string>();
    val.highlights.forEach((h, idx) => {
      if (ids.has(h.candidateId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['highlights', idx, 'candidateId'],
          message: 'Duplicate highlight candidateId',
        });
      }
      ids.add(h.candidateId);

      const norm = h.text.trim().toLowerCase();
      if (texts.has(norm)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['highlights', idx, 'text'],
          message: 'Duplicate highlight text',
        });
      }
      texts.add(norm);
    });
  });

export type StructuredInningsSummaryOutput = z.infer<typeof structuredInningsSummarySchema>;
