import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';

describe('Backend environment validation', () => {
  it('accepts valid development defaults without future-module secrets', () => {
    const env = parseEnv({
      NODE_ENV: 'development',
      PORT: '5000',
      FRONTEND_URL: 'http://localhost:5173',
      GROQ_API_KEY: '',
      JWT_SECRET: '',
    });

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(5000);
    expect(env.GROQ_API_KEY).toBeUndefined();
    expect(env.JWT_SECRET).toBeUndefined();
  });

  it('rejects invalid PORT values', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        PORT: 'not-a-port',
      }),
    ).toThrow(/Invalid environment configuration/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        PORT: '70000',
      }),
    ).toThrow(/Invalid environment configuration/);
  });

  it('rejects invalid NODE_ENV and malformed URLs', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'staging',
      }),
    ).toThrow(/Invalid environment configuration/);

    expect(() =>
      parseEnv({
        FRONTEND_URL: 'not-a-url',
      }),
    ).toThrow(/Invalid environment configuration/);

    expect(() =>
      parseEnv({
        DATABASE_URL: 'mysql://localhost:3306/db',
      }),
    ).toThrow(/DATABASE_URL/);

    expect(() =>
      parseEnv({
        REDIS_URL: 'http://localhost:6379',
      }),
    ).toThrow(/REDIS_URL/);
  });

  it('requires DATABASE_URL and REDIS_URL in production', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
      }),
    ).toThrow(/DATABASE_URL is required in production/);
  });
});
