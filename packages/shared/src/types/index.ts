import type {
  MATCH_STATUSES,
  PREDICTION_BUCKETS,
  USER_ROLES,
  WEBSOCKET_EVENT_TYPES,
} from '../constants/index.js';

export * from './websocket.types.js';
export * from './prediction.types.js';
export * from './leaderboard.types.js';
export * from './chat.types.js';
export * from './moderation.types.js';
export * from './commentary.types.js';
export * from './ask.types.js';
export * from './summary.types.js';
export * from './push.types.js';
export * from './admin.types.js';

export type UserRole = (typeof USER_ROLES)[number];
export type PredictionBucket = (typeof PREDICTION_BUCKETS)[number];
export type MatchStatus = (typeof MATCH_STATUSES)[number];
export type WebSocketEventType = (typeof WEBSOCKET_EVENT_TYPES)[number];

export interface HealthResponse {
  status: 'ok';
}

export type ServiceStatus = 'up' | 'down';

export interface ReadinessResponse {
  status: 'ready' | 'not_ready';
  services: {
    postgres: ServiceStatus;
    redis: ServiceStatus;
  };
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt?: string;
}

export interface SignupRequest {
  name: string;
  email: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export interface CurrentUserResponse {
  user: PublicUser;
}

export interface LogoutResponse {
  message: string;
}
