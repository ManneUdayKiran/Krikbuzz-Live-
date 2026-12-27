-- Module 13: Administrator Dashboard, Audit Logs, Chat Soft-Hide Metadata, and AI Telemetry

ALTER TYPE "OutboxEventType" ADD VALUE IF NOT EXISTS 'CHAT_MESSAGE_HIDDEN';

ALTER TABLE "chat_messages"
  ADD COLUMN IF NOT EXISTS "hidden_by_admin_id" UUID,
  ADD COLUMN IF NOT EXISTS "hidden_reason" VARCHAR(300),
  ADD COLUMN IF NOT EXISTS "hidden_at" TIMESTAMPTZ(3);

CREATE INDEX IF NOT EXISTS "chat_messages_deleted_at_created_at_idx"
  ON "chat_messages" ("deleted_at", "created_at" DESC);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chat_messages_hidden_by_admin_id_fkey'
  ) THEN
    ALTER TABLE "chat_messages"
      ADD CONSTRAINT "chat_messages_hidden_by_admin_id_fkey"
      FOREIGN KEY ("hidden_by_admin_id") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "admin_audit_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "admin_id" UUID NOT NULL,
  "action" VARCHAR(64) NOT NULL,
  "target_type" VARCHAR(48) NOT NULL,
  "target_id" VARCHAR(128),
  "reason" VARCHAR(500),
  "metadata" JSONB,
  "status" VARCHAR(24) NOT NULL DEFAULT 'SUCCESS',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "admin_audit_logs_admin_id_fkey"
    FOREIGN KEY ("admin_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "admin_audit_logs_admin_id_created_at_idx"
  ON "admin_audit_logs" ("admin_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "admin_audit_logs_action_created_at_idx"
  ON "admin_audit_logs" ("action", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "admin_audit_logs_target_type_target_id_idx"
  ON "admin_audit_logs" ("target_type", "target_id");

CREATE INDEX IF NOT EXISTS "admin_audit_logs_created_at_idx"
  ON "admin_audit_logs" ("created_at" DESC);

CREATE TABLE IF NOT EXISTS "chat_moderation_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "match_id" VARCHAR(64) NOT NULL,
  "status" VARCHAR(24) NOT NULL,
  "source" VARCHAR(24) NOT NULL,
  "category" VARCHAR(64),
  "latency_ms" INTEGER,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chat_moderation_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "chat_moderation_logs_created_at_idx"
  ON "chat_moderation_logs" ("created_at" DESC);

CREATE INDEX IF NOT EXISTS "chat_moderation_logs_match_id_created_at_idx"
  ON "chat_moderation_logs" ("match_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "ask_query_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "match_id" VARCHAR(64) NOT NULL,
  "intent" VARCHAR(64) NOT NULL,
  "status" VARCHAR(32) NOT NULL,
  "source" VARCHAR(24) NOT NULL,
  "input_tokens" INTEGER,
  "output_tokens" INTEGER,
  "latency_ms" INTEGER,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ask_query_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ask_query_logs_created_at_idx"
  ON "ask_query_logs" ("created_at" DESC);

CREATE INDEX IF NOT EXISTS "ask_query_logs_match_id_created_at_idx"
  ON "ask_query_logs" ("match_id", "created_at" DESC);
