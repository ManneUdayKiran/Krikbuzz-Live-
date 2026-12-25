export type AiErrorCode =
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'MODEL_UNAVAILABLE'
  | 'UNSUPPORTED_STRUCTURED_OUTPUT'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'PROVIDER_ERROR'
  | 'INVALID_RESPONSE'
  | 'CIRCUIT_OPEN'
  | 'OVERLOADED';

export class AiServiceError extends Error {
  public readonly code: AiErrorCode;
  public readonly isRetryable: boolean;
  public readonly statusCode: number;
  public readonly retryAfterMs: number | undefined;

  constructor(params: {
    code: AiErrorCode;
    message: string;
    isRetryable?: boolean;
    statusCode?: number;
    retryAfterMs?: number;
  }) {
    super(params.message);
    this.name = 'AiServiceError';
    this.code = params.code;
    this.isRetryable = params.isRetryable ?? false;
    this.statusCode = params.statusCode ?? 503;
    this.retryAfterMs = params.retryAfterMs;
  }
}
