-- Module 11: AI Innings Summary ownership/versioning metadata & recovery/outbox partial indexes

ALTER TYPE "SummaryStatus" ADD VALUE IF NOT EXISTS 'FALLBACK';

ALTER TABLE "innings_summaries"
  ADD COLUMN "source" "CommentarySource",
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "last_error_code" VARCHAR(64),
  ADD COLUMN "next_retry_at" TIMESTAMPTZ(3),
  ADD COLUMN "processing_until" TIMESTAMPTZ(3),
  ADD COLUMN "processing_token" VARCHAR(128),
  ADD COLUMN "input_tokens" INTEGER,
  ADD COLUMN "output_tokens" INTEGER,
  ADD COLUMN "latency_ms" INTEGER;

-- Preserve any existing completed rows safely
UPDATE "innings_summaries"
SET "source" = 'AI',
    "version" = GREATEST("version", 1)
WHERE "status" = 'COMPLETED'
  AND "summary" IS NOT NULL
  AND "source" IS NULL;

ALTER TABLE "innings_summaries"
  ADD CONSTRAINT "innings_summaries_version_non_neg_chk" CHECK ("version" >= 0),
  ADD CONSTRAINT "innings_summaries_attempts_non_neg_chk" CHECK ("attempts" >= 0);

-- Partial index for bounded innings summary recovery & backfill
CREATE INDEX "innings_summaries_recovery_idx"
  ON "innings_summaries"("status", "next_retry_at", "updated_at")
  WHERE "status" IN ('PENDING', 'PROCESSING', 'FAILED');

-- Partial outbox indexes isolating SUMMARY_REQUESTED and SUMMARY_GENERATED from live BALL_CREATED
CREATE INDEX "outbox_events_summary_req_idx"
  ON "outbox_events"("available_at", "seq")
  WHERE "event_type" = 'SUMMARY_REQUESTED';

CREATE INDEX "outbox_events_summary_gen_idx"
  ON "outbox_events"("available_at", "created_at")
  WHERE "event_type" = 'SUMMARY_GENERATED';
