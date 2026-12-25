import { z } from 'zod';

export const summaryLookupQuerySchema = z.object({
  cycle: z.coerce.number().int().min(1).max(100_000).optional(),
  innings: z.coerce.number().int().min(1).max(2).optional(),
});

export const summaryListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});
