import * as database from '@krikbuzz/database';

export function logAdminAuditAsync(params: {
  adminId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
  status?: string;
}): void {
  const fn = database.recordAdminAuditLogSafe;
  if (typeof fn === 'function') {
    void fn(params);
  }
}

export function logChatModerationAsync(params: {
  matchId: string;
  status: 'APPROVED' | 'BLOCKED' | 'RATE_LIMITED' | 'PROVIDER_FAILED';
  source: 'LOCAL' | 'GROQ' | 'SYSTEM';
  category?: string | null;
  latencyMs?: number | null;
}): void {
  const fn = database.recordChatModerationLogSafe;
  if (typeof fn === 'function') {
    void fn(params);
  }
}

export function logAskQueryAsync(params: {
  matchId: string;
  intent: string;
  status:
    | 'ANSWERED'
    | 'UNSUPPORTED'
    | 'CLARIFICATION'
    | 'GUARDRAIL_FAILED'
    | 'PROVIDER_FAILED'
    | 'RATE_LIMITED';
  source: 'GROQ' | 'FALLBACK' | 'CACHE' | 'SYSTEM';
  inputTokens?: number | null;
  outputTokens?: number | null;
  latencyMs?: number | null;
}): void {
  const fn = database.recordAskQueryLogSafe;
  if (typeof fn === 'function') {
    void fn(params);
  }
}
