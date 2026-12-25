-- Module 4: Cricket simulation state, free-hit tracking, shot/boundary metadata, and scheduler cadence

ALTER TYPE "OutboxEventType" ADD VALUE IF NOT EXISTS 'MATCH_STARTED';
ALTER TYPE "OutboxEventType" ADD VALUE IF NOT EXISTS 'OVER_ABANDONED';

ALTER TABLE "matches"
  ADD COLUMN IF NOT EXISTS "next_delivery_at" TIMESTAMPTZ(3);

CREATE INDEX IF NOT EXISTS "matches_sim_schedule_idx"
  ON "matches" ("simulation_enabled", "next_delivery_at")
  WHERE "simulation_enabled" = TRUE;

ALTER TABLE "innings"
  ADD COLUMN IF NOT EXISTS "free_hit_pending" BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE "balls"
  ADD COLUMN IF NOT EXISTS "is_free_hit" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "completed_running_runs" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "boundary_type" VARCHAR(16),
  ADD COLUMN IF NOT EXISTS "match_phase" VARCHAR(16);

ALTER TABLE "balls"
  ADD CONSTRAINT "balls_completed_running_runs_chk"
  CHECK ("completed_running_runs" >= 0);

ALTER TABLE "balls"
  ADD CONSTRAINT "balls_boundary_type_chk"
  CHECK ("boundary_type" IS NULL OR "boundary_type" IN ('FOUR', 'SIX'));

ALTER TABLE "balls"
  ADD CONSTRAINT "balls_match_phase_chk"
  CHECK ("match_phase" IS NULL OR "match_phase" IN ('POWERPLAY', 'MIDDLE', 'DEATH'));
