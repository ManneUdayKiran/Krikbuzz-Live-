import { createSignupSchema, loginSchema } from '@krikbuzz/shared';
import { getEnv } from '../../config/env.js';

export function getSignupRequestSchema() {
  const env = getEnv();
  return createSignupSchema(env.AUTH_PASSWORD_MIN_LENGTH);
}

export const loginRequestSchema = loginSchema;
