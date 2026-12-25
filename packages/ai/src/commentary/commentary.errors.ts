export type CommentaryFailureCode =
  | 'MISSING_API_KEY'
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_RATE_LIMIT'
  | 'PROVIDER_AUTH_ERROR'
  | 'PROVIDER_UNAVAILABLE'
  | 'MODEL_UNAVAILABLE'
  | 'INVALID_JSON'
  | 'INVALID_SCHEMA'
  | 'FACTUAL_VALIDATION_FAILED'
  | 'UNSUPPORTED_CLAIM'
  | 'CIRCUIT_OPEN'
  | 'BUDGET_EXHAUSTED'
  | 'DATABASE_ERROR'
  | 'QUEUE_ERROR';

export class CommentaryGenerationError extends Error {
  public readonly code: CommentaryFailureCode;
  public readonly isRetryable: boolean;
  public readonly retryAfterMs: number | undefined;

  constructor(params: {
    code: CommentaryFailureCode;
    message: string;
    isRetryable?: boolean;
    retryAfterMs?: number;
  }) {
    super(params.message);
    this.name = 'CommentaryGenerationError';
    this.code = params.code;
    this.isRetryable = params.isRetryable ?? false;
    this.retryAfterMs = params.retryAfterMs;
  }
}
