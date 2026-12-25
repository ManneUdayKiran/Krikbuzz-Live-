-- Module 7: Prediction voiding outbox support, leaderboard revision counter, and partial claim index

ALTER TYPE "OutboxEventType" ADD VALUE IF NOT EXISTS 'PREDICTION_VOID_REQUESTED';

ALTER TABLE "matches"
  ADD COLUMN IF NOT EXISTS "leaderboard_revision" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "matches"
  ADD CONSTRAINT "matches_leaderboard_revision_non_neg_chk"
  CHECK ("leaderboard_revision" >= 0);

ALTER TABLE "predictions"
  ADD COLUMN IF NOT EXISTS "void_reason" VARCHAR(128);

CREATE INDEX IF NOT EXISTS "outbox_events_prediction_worker_idx"
  ON "outbox_events" ("event_type", "available_at", "created_at")
  WHERE "status" IN ('PENDING', 'FAILED');
