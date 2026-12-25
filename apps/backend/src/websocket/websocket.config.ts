import { getEnv } from '../config/env.js';
import type { WebSocketServerConfig } from './websocket.types.js';

export function getWebSocketConfig(
  overrides: Partial<WebSocketServerConfig> = {},
): WebSocketServerConfig {
  const env = getEnv();

  const origins = [env.FRONTEND_URL];
  if (env.NODE_ENV === 'development') {
    origins.push('http://localhost:5173', 'http://127.0.0.1:5173', `http://localhost:${env.PORT}`);
  }

  return {
    wsPath: env.WS_PATH,
    heartbeatIntervalMs: env.WS_HEARTBEAT_INTERVAL_MS,
    maxBufferedBytes: env.WS_MAX_BUFFERED_BYTES,
    replayBatchSize: env.WS_REPLAY_BATCH_SIZE,
    maxPendingEvents: env.WS_MAX_PENDING_EVENTS,
    reconciliationIntervalMs: env.WS_RECONCILIATION_INTERVAL_MS,
    maxPayloadBytes: env.WS_MAX_PAYLOAD_BYTES,
    redisChannelPrefix: env.REDIS_CHANNEL_PREFIX,
    allowedOrigins: Array.from(new Set(origins)),
    ...overrides,
  };
}
