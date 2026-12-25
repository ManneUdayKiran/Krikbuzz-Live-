import { AiServiceError } from './ai-errors.js';

export interface BoundedRetryOptions {
  maxRetries: number;
  deadlineMs: number;
  baseDelayMs?: number;
  onRetry?: () => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executes an operation under a hard deadline and bounded retry budget, retrying only errors
 * flagged `isRetryable` (timeouts, 429, 5xx, malformed structured responses).
 */
export async function executeWithBoundedRetry<T>(
  operation: (remainingMs: number, attempt: number) => Promise<T>,
  options: BoundedRetryOptions,
): Promise<T> {
  const startMs = Date.now();
  const baseDelayMs = options.baseDelayMs ?? 150;
  let lastError: unknown;

  for (let attempt = 0; attempt <= options.maxRetries; attempt += 1) {
    const elapsedMs = Date.now() - startMs;
    const remainingMs = options.deadlineMs - elapsedMs;
    if (remainingMs <= 20) {
      throw (
        lastError ??
        new AiServiceError({
          code: 'TIMEOUT',
          message: 'AI request deadline exceeded',
          isRetryable: false,
        })
      );
    }

    try {
      return await operation(remainingMs, attempt);
    } catch (error) {
      lastError = error;
      const isRetryable = error instanceof AiServiceError && error.isRetryable;
      if (!isRetryable || attempt >= options.maxRetries) {
        throw error;
      }

      const delayMs = Math.min(baseDelayMs * Math.pow(2, attempt), 600);
      const timeLeftAfterDelay = options.deadlineMs - (Date.now() - startMs) - delayMs;
      if (timeLeftAfterDelay <= 50) {
        throw error;
      }

      options.onRetry?.();
      await sleep(delayMs);
    }
  }

  throw lastError;
}

/**
 * Lightweight concurrency gate rejecting excess callers immediately instead of queuing unboundedly.
 */
export class ConcurrencyGate {
  private active = 0;
  private readonly maxConcurrent: number;

  constructor(maxConcurrent: number) {
    this.maxConcurrent = Math.max(1, maxConcurrent);
  }

  public tryAcquire(): (() => void) | null {
    if (this.active >= this.maxConcurrent) {
      return null;
    }
    this.active += 1;
    let released = false;
    return () => {
      if (!released) {
        released = true;
        this.active = Math.max(0, this.active - 1);
      }
    };
  }

  public getActiveCount(): number {
    return this.active;
  }
}

/**
 * Simple circuit breaker preventing cascading hangs when the external LLM provider experiences an outage.
 */
export class SimpleCircuitBreaker {
  private consecutiveFailures = 0;
  private openUntilMs = 0;
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;

  constructor(failureThreshold = 5, cooldownMs = 15_000) {
    this.failureThreshold = failureThreshold;
    this.cooldownMs = cooldownMs;
  }

  public isOpen(nowMs = Date.now()): boolean {
    if (this.openUntilMs === 0) {
      return false;
    }
    if (nowMs >= this.openUntilMs) {
      // Allow half-open probe cleanly.
      this.openUntilMs = 0;
      this.consecutiveFailures = Math.max(0, this.failureThreshold - 1);
      return false;
    }
    return true;
  }

  public recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.openUntilMs = 0;
  }

  public recordProviderFailure(nowMs = Date.now()): void {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.openUntilMs = nowMs + this.cooldownMs;
    }
  }
}
