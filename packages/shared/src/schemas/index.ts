import { z } from 'zod';
import {
  AUTH_EMAIL_MAX_LENGTH,
  AUTH_NAME_MAX_LENGTH,
  AUTH_NAME_MIN_LENGTH,
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH_DEMO,
  AUTH_PASSWORD_MIN_LENGTH_PROD,
  MATCH_STATUSES,
  PREDICTION_BUCKETS,
  USER_ROLES,
  WEBSOCKET_EVENT_TYPES,
} from '../constants/index.js';

export * from './websocket.schemas.js';
export * from './prediction.schemas.js';
export * from './chat.schemas.js';
export * from './commentary.schemas.js';
export * from './ask.schemas.js';
export * from './summary.schemas.js';
export * from './push.schemas.js';
export * from './admin.schemas.js';

export const userRoleSchema = z.enum(USER_ROLES);
export const predictionBucketSchema = z.enum(PREDICTION_BUCKETS);
export const matchStatusSchema = z.enum(MATCH_STATUSES);
export const webSocketEventTypeSchema = z.enum(WEBSOCKET_EVENT_TYPES);

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const normalizedEmailSchema = z
  .string({
    required_error: 'Email is required',
    invalid_type_error: 'Email must be a string',
  })
  .trim()
  .min(1, 'Email is required')
  .max(AUTH_EMAIL_MAX_LENGTH, `Email must be at most ${AUTH_EMAIL_MAX_LENGTH} characters`)
  .email('Enter a valid email address')
  .transform((value) => value.toLowerCase());

export const signupNameSchema = z
  .string({
    required_error: 'Name is required',
    invalid_type_error: 'Name must be a string',
  })
  .trim()
  .min(AUTH_NAME_MIN_LENGTH, `Name must be at least ${AUTH_NAME_MIN_LENGTH} characters`)
  .max(AUTH_NAME_MAX_LENGTH, `Name must be at most ${AUTH_NAME_MAX_LENGTH} characters`);

export function createSignupPasswordSchema(minLength: number = AUTH_PASSWORD_MIN_LENGTH_PROD) {
  const effectiveMin = Math.max(
    AUTH_PASSWORD_MIN_LENGTH_DEMO,
    Math.min(minLength, AUTH_PASSWORD_MAX_LENGTH),
  );

  // Passwords are never trimmed or modified so passphrases with spaces remain intact.
  return z
    .string({
      required_error: 'Password is required',
      invalid_type_error: 'Password must be a string',
    })
    .min(effectiveMin, `Password must be at least ${effectiveMin} characters`)
    .max(
      AUTH_PASSWORD_MAX_LENGTH,
      `Password must be at most ${AUTH_PASSWORD_MAX_LENGTH} characters`,
    );
}

export function createSignupSchema(minPasswordLength: number = AUTH_PASSWORD_MIN_LENGTH_PROD) {
  return z
    .object({
      name: signupNameSchema,
      email: normalizedEmailSchema,
      password: createSignupPasswordSchema(minPasswordLength),
    })
    .strict();
}

export const signupSchema = createSignupSchema(AUTH_PASSWORD_MIN_LENGTH_PROD);

export const loginSchema = z
  .object({
    email: normalizedEmailSchema,
    password: z
      .string({
        required_error: 'Password is required',
        invalid_type_error: 'Password must be a string',
      })
      .min(1, 'Password is required')
      .max(
        AUTH_PASSWORD_MAX_LENGTH,
        `Password must be at most ${AUTH_PASSWORD_MAX_LENGTH} characters`,
      ),
  })
  .strict();
