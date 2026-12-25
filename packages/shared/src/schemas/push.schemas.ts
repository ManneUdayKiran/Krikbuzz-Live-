import { z } from 'zod';

const BASE64_URL_REGEX = /^[A-Za-z0-9_-]+={0,2}$/;

export const pushSubscriptionKeysSchema = z
  .object({
    p256dh: z
      .string()
      .trim()
      .min(32, 'Invalid p256dh subscription key length')
      .max(200, 'Invalid p256dh subscription key length')
      .regex(BASE64_URL_REGEX, 'p256dh must be base64url encoded'),
    auth: z
      .string()
      .trim()
      .min(16, 'Invalid auth subscription key length')
      .max(100, 'Invalid auth subscription key length')
      .regex(BASE64_URL_REGEX, 'auth must be base64url encoded'),
  })
  .strict();

export const pushSubscribeRequestSchema = z
  .object({
    subscription: z
      .object({
        endpoint: z
          .string()
          .trim()
          .min(16, 'Push endpoint URL is required')
          .max(2048, 'Push endpoint URL exceeds maximum length')
          .url('Push endpoint must be a valid URL'),
        expirationTime: z.number().nullable().optional(),
        keys: pushSubscriptionKeysSchema,
      })
      .strict(),
    matchId: z.string().trim().min(1).max(64).optional(),
    currentMatchOnly: z.boolean().optional(),
    selectedTeamId: z.string().trim().min(1).max(64).nullable().optional(),
    deviceLabel: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

export const pushTestNotificationSchema = z
  .object({
    subscriptionId: z.string().uuid().optional(),
    matchId: z.string().trim().min(1).max(64).optional(),
  })
  .strict();
