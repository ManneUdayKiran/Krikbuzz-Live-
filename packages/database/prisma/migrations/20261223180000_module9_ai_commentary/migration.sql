-- Module 9: Asynchronous AI Cricket Commentary state, ownership, versioning, & worker indexes

CREATE TYPE "CommentarySource" AS ENUM ('AI', 'TEMPLATE');

ALTER TABLE "balls"
  ADD COLUMN "commentary_source" "CommentarySource",
  ADD COLUMN "commentary_version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "commentary_attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "commentary_last_attempt_at" TIMESTAMPTZ(3),
  ADD COLUMN "commentary_next_retry_at" TIMESTAMPTZ(3),
  ADD COLUMN "commentary_processing_until" TIMESTAMPTZ(3),
  ADD COLUMN "commentary_processing_token" VARCHAR(128),
  ADD COLUMN "commentary_error_code" VARCHAR(64),
  ADD COLUMN "commentary_input_tokens" INTEGER,
  ADD COLUMN "commentary_output_tokens" INTEGER,
  ADD COLUMN "commentary_latency_ms" INTEGER;

-- Preserve any pre-existing historical rows safely before attaching strict source consistency constraints
UPDATE "balls"
SET "commentary_source" = 'AI',
    "commentary_version" = GREATEST("commentary_version", 1)
WHERE "commentary_status" = 'COMPLETED'
  AND "commentary" IS NOT NULL
  AND LENGTH(BTRIM("commentary")) > 0
  AND "commentary_source" IS NULL;

UPDATE "balls"
SET "commentary_source" = 'TEMPLATE',
    "commentary_version" = GREATEST("commentary_version", 1)
WHERE "commentary_status" = 'FALLBACK'
  AND "commentary" IS NOT NULL
  AND LENGTH(BTRIM("commentary")) > 0
  AND "commentary_source" IS NULL;

ALTER TABLE "balls"
  ADD CONSTRAINT "balls_commentary_version_non_neg_chk" CHECK ("commentary_version" >= 0),
  ADD CONSTRAINT "balls_commentary_attempts_non_neg_chk" CHECK ("commentary_attempts" >= 0),
  ADD CONSTRAINT "balls_commentary_completed_ai_chk" CHECK (
    "commentary_status" <> 'COMPLETED'
    OR (
      "commentary" IS NOT NULL
      AND LENGTH(BTRIM("commentary")) > 0
      AND "commentary_source" = 'AI'
    )
  ),
  ADD CONSTRAINT "balls_commentary_fallback_template_chk" CHECK (
    "commentary_status" <> 'FALLBACK'
    OR (
      "commentary" IS NOT NULL
      AND LENGTH(BTRIM("commentary")) > 0
      AND "commentary_source" = 'TEMPLATE'
    )
  );

-- Partial index for bounded commentary recovery & backfill scans
CREATE INDEX "balls_commentary_recovery_idx"
  ON "balls"("commentary_status", "commentary_next_retry_at", "occurred_at")
  WHERE "commentary_status" IN ('PENDING', 'PROCESSING', 'FALLBACK', 'FAILED');

-- Partial outbox indexes isolating COMMENTARY_REQUESTED / COMMENTARY_GENERATED from live BALL_CREATED
CREATE INDEX "outbox_events_commentary_req_idx"
  ON "outbox_events"("available_at", "seq")
  WHERE "event_type" = 'COMMENTARY_REQUESTED';

CREATE INDEX "outbox_events_commentary_gen_idx"
  ON "outbox_events"("available_at", "created_at")
  WHERE "event_type" = 'COMMENTARY_GENERATED';
