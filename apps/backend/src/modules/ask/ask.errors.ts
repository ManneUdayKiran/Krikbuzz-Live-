import { AppError } from '../../utils/AppError.js';

export class AskDisabledError extends AppError {
  constructor() {
    super(503, 'ASK_SERVICE_UNAVAILABLE', 'Ask the Match is currently disabled.');
    this.name = 'AskDisabledError';
  }
}

export class AskProviderUnavailableError extends AppError {
  constructor(message = 'AI question classification is temporarily unavailable. Please retry.') {
    super(503, 'ASK_PROVIDER_UNAVAILABLE', message);
    this.name = 'AskProviderUnavailableError';
  }
}

export class AskRateLimitError extends AppError {
  public readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number, limit: number, windowMs: number) {
    const windowSec = Math.max(1, Math.round(windowMs / 1000));
    super(
      429,
      'ASK_RATE_LIMIT_EXCEEDED',
      `Rate limit exceeded. You can ask up to ${limit} questions every ${windowSec} seconds.`,
      undefined,
      { retryAfterSeconds },
    );
    this.name = 'AskRateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
