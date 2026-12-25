-- Module 12: Web Push Subscriptions Metadata, Durable NotificationDelivery Idempotency & Wicket Outbox Index

CREATE TYPE "NotificationDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'EXPIRED', 'SKIPPED');

ALTER TABLE "push_subscriptions"
  ADD COLUMN IF NOT EXISTS "match_id" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "current_match_only" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "selected_team_id" UUID,
  ADD COLUMN IF NOT EXISTS "device_label" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "expiration_time" BIGINT,
  ADD COLUMN IF NOT EXISTS "last_success_at" TIMESTAMPTZ(3),
  ADD COLUMN IF NOT EXISTS "last_failure_at" TIMESTAMPTZ(3),
  ADD COLUMN IF NOT EXISTS "last_error_code" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "failure_count" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "push_subscriptions"
  ADD CONSTRAINT "push_subscriptions_match_id_fkey"
  FOREIGN KEY ("match_id") REFERENCES "matches"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "push_subscriptions_enabled_match_id_idx"
  ON "push_subscriptions" ("enabled", "match_id");

CREATE INDEX IF NOT EXISTS "push_subscriptions_user_id_enabled_idx"
  ON "push_subscriptions" ("user_id", "enabled");

CREATE TABLE IF NOT EXISTS "notification_deliveries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "subscription_id" UUID NOT NULL,
  "match_id" VARCHAR(64) NOT NULL,
  "ball_id" UUID NOT NULL,
  "event_type" VARCHAR(64) NOT NULL,
  "status" "NotificationDeliveryStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "provider_status_code" INTEGER,
  "last_error_code" VARCHAR(64),
  "sent_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notification_deliveries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notification_deliveries_subscription_id_fkey"
    FOREIGN KEY ("subscription_id") REFERENCES "push_subscriptions"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "notification_deliveries_match_id_fkey"
    FOREIGN KEY ("match_id") REFERENCES "matches"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "notification_deliveries_ball_id_fkey"
    FOREIGN KEY ("ball_id") REFERENCES "balls"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "notification_deliveries_subscription_id_ball_id_event_type_key"
  ON "notification_deliveries" ("subscription_id", "ball_id", "event_type");

CREATE INDEX IF NOT EXISTS "notification_deliveries_ball_id_status_idx"
  ON "notification_deliveries" ("ball_id", "status");

ALTER TABLE "notification_deliveries"
  ADD CONSTRAINT "notification_deliveries_attempts_nonneg_chk"
  CHECK ("attempts" >= 0);

ALTER TABLE "push_subscriptions"
  ADD CONSTRAINT "push_subscriptions_failure_count_nonneg_chk"
  CHECK ("failure_count" >= 0);

CREATE INDEX IF NOT EXISTS "outbox_events_wicket_push_idx"
  ON "outbox_events" ("available_at" ASC, "seq" ASC)
  WHERE "event_type" = 'WICKET_NOTIFICATION_REQUESTED'
    AND "status" IN ('PENDING', 'FAILED', 'PROCESSING');
