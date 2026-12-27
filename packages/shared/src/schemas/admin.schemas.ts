import { z } from 'zod';

export const adminTimeRangeSchema = z.enum(['1h', '24h', '7d']).default('24h');

export const adminPaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminOverviewQuerySchema = z.object({
  range: adminTimeRangeSchema.optional(),
});

export const adminUsersQuerySchema = adminPaginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  role: z.enum(['all', 'fan', 'admin']).default('all'),
  status: z.enum(['all', 'active', 'suspended']).default('all'),
  sortBy: z.enum(['createdAt', 'lastLoginAt', 'name', 'predictions', 'chats']).default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

export const adminUpdateUserStatusBodySchema = z
  .object({
    isActive: z.boolean(),
    reason: z.string().trim().max(300).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.isActive && (!data.reason || data.reason.trim().length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'Suspension reason must be at least 3 characters',
      });
    }
  });

export const adminChatMessagesQuerySchema = adminPaginationQuerySchema.extend({
  matchId: z.string().trim().max(64).optional(),
  visibility: z.enum(['all', 'visible', 'hidden']).default('all'),
  search: z.string().trim().max(120).optional(),
  userId: z.string().uuid().optional(),
});

export const adminHideChatMessageBodySchema = z.object({
  reason: z.string().trim().min(3, 'Moderation reason must be at least 3 characters').max(300),
});

export const adminPredictionsQuerySchema = adminPaginationQuerySchema.extend({
  matchId: z.string().trim().max(64).default('demo'),
  cycle: z.coerce.number().int().min(1).optional(),
  innings: z.coerce.number().int().min(1).max(2).optional(),
  over: z.coerce.number().int().min(1).max(50).optional(),
  status: z.enum(['all', 'SUBMITTED', 'LOCKED', 'SCORED', 'VOID']).default('all'),
  bucket: z.enum(['all', '0-5', '6-10', '11+']).default('all'),
  search: z.string().trim().max(120).optional(),
});

export const adminAuditLogsQuerySchema = adminPaginationQuerySchema.extend({
  action: z.string().trim().max(64).optional(),
  adminId: z.string().uuid().optional(),
  targetType: z.string().trim().max(48).optional(),
  dateFrom: z.string().datetime().optional(),
  dateTo: z.string().datetime().optional(),
});
