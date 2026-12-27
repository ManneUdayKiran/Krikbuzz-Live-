import type { PUSH_DELIVERY_STATUSES, VOICE_LANGUAGES } from '../constants/index.js';

export type PushDeliveryStatusValue = (typeof PUSH_DELIVERY_STATUSES)[number];
export type VoiceLanguageCode = (typeof VOICE_LANGUAGES)[number];

export interface PushPublicKeyResponse {
  publicKey: string | null;
  enabled: boolean;
  configured: boolean;
}

export interface PushSubscriptionKeysPayload {
  p256dh: string;
  auth: string;
}

export interface PushSubscriptionInput {
  endpoint: string;
  expirationTime?: number | null;
  keys: PushSubscriptionKeysPayload;
}

export interface PushSubscribeRequest {
  subscription: PushSubscriptionInput;
  matchId?: string;
  currentMatchOnly?: boolean;
  selectedTeamId?: string | null;
  deviceLabel?: string;
}

export interface PushSubscriptionSummary {
  id: string;
  endpointMasked: string;
  enabled: boolean;
  matchId: string | null;
  currentMatchOnly: boolean;
  selectedTeamId: string | null;
  deviceLabel: string | null;
  failureCount: number;
  lastSuccessAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PushSubscribeResponse {
  subscription: PushSubscriptionSummary;
  created: boolean;
}

export interface PushStatusResponse {
  configured: boolean;
  enabled: boolean;
  subscriptions: PushSubscriptionSummary[];
}

export interface PushUnsubscribeResponse {
  deleted: boolean;
  id: string;
}

export interface PushTestNotificationRequest {
  subscriptionId?: string;
  matchId?: string;
}

export interface PushTestNotificationResponse {
  sent: boolean;
  acceptedCount: number;
  failedCount: number;
  message: string;
}

export interface WicketPushNotificationPayload {
  type: 'wicket';
  matchId: string;
  ballId: string;
  cycle: number;
  innings: number;
  seq: number;
  title: string;
  body: string;
  url: string;
  tag: string;
  wicketType: string | null;
  dismissedPlayer: string | null;
  dismissedPlayerRuns: number | null;
  dismissedPlayerBalls: number | null;
  bowler: string | null;
  fielder: string | null;
  battingTeam: string | null;
  bowlingTeam: string | null;
  score: {
    runs: number;
    wickets: number;
    overs: string;
  };
  expiresAt: string;
}

export interface PushAdminMetricsResponse {
  totalSubscriptions: number;
  activeSubscriptions: number;
  expiredSubscriptions: number;
  sentDeliveries: number;
  failedDeliveries: number;
  configured: boolean;
  enabled: boolean;
}
