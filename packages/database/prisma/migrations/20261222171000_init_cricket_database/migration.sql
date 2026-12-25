-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('FAN', 'ADMIN');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('SCHEDULED', 'LIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "MatchCycleStatus" AS ENUM ('SCHEDULED', 'LIVE', 'COMPLETED', 'ABANDONED');

-- CreateEnum
CREATE TYPE "InningsStatus" AS ENUM ('NOT_STARTED', 'LIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "OverStatus" AS ENUM ('UPCOMING', 'IN_PROGRESS', 'COMPLETED', 'ABANDONED');

-- CreateEnum
CREATE TYPE "PlayerRole" AS ENUM ('BATTER', 'BOWLER', 'ALL_ROUNDER', 'WICKET_KEEPER');

-- CreateEnum
CREATE TYPE "BattingStyle" AS ENUM ('RIGHT_HAND', 'LEFT_HAND');

-- CreateEnum
CREATE TYPE "BowlingStyle" AS ENUM ('RIGHT_ARM_FAST', 'LEFT_ARM_FAST', 'RIGHT_ARM_MEDIUM', 'LEFT_ARM_MEDIUM', 'OFF_SPIN', 'LEG_SPIN', 'LEFT_ARM_ORTHODOX', 'LEFT_ARM_WRIST_SPIN', 'NONE');

-- CreateEnum
CREATE TYPE "ExtraType" AS ENUM ('NONE', 'WIDE', 'NO_BALL', 'BYE', 'LEG_BYE');

-- CreateEnum
CREATE TYPE "WicketType" AS ENUM ('BOWLED', 'CAUGHT', 'LBW', 'RUN_OUT', 'STUMPED', 'HIT_WICKET');

-- CreateEnum
CREATE TYPE "PredictionBucket" AS ENUM ('ZERO_TO_FIVE', 'SIX_TO_TEN', 'ELEVEN_PLUS');

-- CreateEnum
CREATE TYPE "PredictionStatus" AS ENUM ('SUBMITTED', 'LOCKED', 'SCORED', 'VOID');

-- CreateEnum
CREATE TYPE "ModerationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "CommentaryStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FALLBACK', 'FAILED');

-- CreateEnum
CREATE TYPE "SummaryStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'PUBLISHED', 'FAILED');

-- CreateEnum
CREATE TYPE "OutboxEventType" AS ENUM ('BALL_CREATED', 'COMMENTARY_REQUESTED', 'COMMENTARY_GENERATED', 'OVER_COMPLETED', 'PREDICTION_SCORING_REQUESTED', 'LEADERBOARD_UPDATED', 'CHAT_APPROVED', 'INNINGS_COMPLETED', 'SUMMARY_REQUESTED', 'SUMMARY_GENERATED', 'MATCH_COMPLETED', 'WICKET_NOTIFICATION_REQUESTED');

-- CreateEnum
CREATE TYPE "MatchResultType" AS ENUM ('WIN', 'TIE', 'NO_RESULT');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'FAN',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "last_login_at" TIMESTAMPTZ(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teams" (
    "id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "short_name" VARCHAR(10) NOT NULL,
    "country_code" VARCHAR(4) NOT NULL,
    "primary_color" VARCHAR(16) NOT NULL,
    "secondary_color" VARCHAR(16) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "players" (
    "id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "short_name" VARCHAR(32) NOT NULL,
    "role" "PlayerRole" NOT NULL,
    "batting_style" "BattingStyle" NOT NULL,
    "bowling_style" "BowlingStyle" NOT NULL,
    "jersey_number" INTEGER,
    "default_batting_position" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matches" (
    "id" VARCHAR(64) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "team_a_id" UUID NOT NULL,
    "team_b_id" UUID NOT NULL,
    "status" "MatchStatus" NOT NULL DEFAULT 'SCHEDULED',
    "format" VARCHAR(16) NOT NULL DEFAULT 'T20',
    "overs_per_innings" INTEGER NOT NULL DEFAULT 20,
    "balls_per_over" INTEGER NOT NULL DEFAULT 6,
    "current_seq" BIGINT NOT NULL DEFAULT 0,
    "current_cycle_id" UUID,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "simulation_enabled" BOOLEAN NOT NULL DEFAULT false,
    "simulation_interval_ms" INTEGER NOT NULL DEFAULT 2000,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_cycles" (
    "id" UUID NOT NULL,
    "match_id" VARCHAR(64) NOT NULL,
    "cycle_number" INTEGER NOT NULL,
    "status" "MatchCycleStatus" NOT NULL DEFAULT 'SCHEDULED',
    "current_innings_number" INTEGER NOT NULL DEFAULT 1,
    "toss_winner_team_id" UUID,
    "first_batting_team_id" UUID NOT NULL,
    "winner_team_id" UUID,
    "result_type" "MatchResultType",
    "result_description" VARCHAR(255),
    "start_seq" BIGINT,
    "end_seq" BIGINT,
    "started_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "match_cycles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_players" (
    "id" UUID NOT NULL,
    "cycle_id" UUID NOT NULL,
    "player_id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "batting_position" INTEGER NOT NULL,
    "is_captain" BOOLEAN NOT NULL DEFAULT false,
    "is_wicket_keeper" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "innings" (
    "id" UUID NOT NULL,
    "match_id" VARCHAR(64) NOT NULL,
    "cycle_id" UUID NOT NULL,
    "innings_number" INTEGER NOT NULL,
    "batting_team_id" UUID NOT NULL,
    "bowling_team_id" UUID NOT NULL,
    "status" "InningsStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "total_runs" INTEGER NOT NULL DEFAULT 0,
    "wickets" INTEGER NOT NULL DEFAULT 0,
    "legal_balls" INTEGER NOT NULL DEFAULT 0,
    "total_deliveries" INTEGER NOT NULL DEFAULT 0,
    "wides" INTEGER NOT NULL DEFAULT 0,
    "no_balls" INTEGER NOT NULL DEFAULT 0,
    "byes" INTEGER NOT NULL DEFAULT 0,
    "leg_byes" INTEGER NOT NULL DEFAULT 0,
    "target" INTEGER,
    "striker_id" UUID,
    "non_striker_id" UUID,
    "current_bowler_id" UUID,
    "next_batter_position" INTEGER NOT NULL DEFAULT 3,
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "innings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "overs" (
    "id" UUID NOT NULL,
    "match_id" VARCHAR(64) NOT NULL,
    "innings_id" UUID NOT NULL,
    "over_number" INTEGER NOT NULL,
    "status" "OverStatus" NOT NULL DEFAULT 'UPCOMING',
    "bowler_id" UUID,
    "total_runs" INTEGER NOT NULL DEFAULT 0,
    "wickets" INTEGER NOT NULL DEFAULT 0,
    "legal_balls" INTEGER NOT NULL DEFAULT 0,
    "total_deliveries" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "predictions_scored_at" TIMESTAMPTZ(3),
    "actual_bucket" "PredictionBucket",
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "overs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "balls" (
    "id" UUID NOT NULL,
    "match_id" VARCHAR(64) NOT NULL,
    "innings_id" UUID NOT NULL,
    "over_id" UUID NOT NULL,
    "seq" BIGINT NOT NULL,
    "delivery_number" INTEGER NOT NULL,
    "legal_ball_number" INTEGER,
    "striker_id" UUID NOT NULL,
    "non_striker_id" UUID NOT NULL,
    "bowler_id" UUID NOT NULL,
    "dismissed_player_id" UUID,
    "fielder_id" UUID,
    "extra_type" "ExtraType" NOT NULL DEFAULT 'NONE',
    "runs_off_bat" INTEGER NOT NULL DEFAULT 0,
    "wide_runs" INTEGER NOT NULL DEFAULT 0,
    "no_ball_runs" INTEGER NOT NULL DEFAULT 0,
    "bye_runs" INTEGER NOT NULL DEFAULT 0,
    "leg_bye_runs" INTEGER NOT NULL DEFAULT 0,
    "total_runs" INTEGER NOT NULL,
    "is_legal" BOOLEAN NOT NULL,
    "is_wicket" BOOLEAN NOT NULL DEFAULT false,
    "wicket_type" "WicketType",
    "credited_to_bowler" BOOLEAN NOT NULL DEFAULT false,
    "innings_runs_after" INTEGER NOT NULL,
    "innings_wickets_after" INTEGER NOT NULL,
    "innings_legal_balls_after" INTEGER NOT NULL,
    "striker_after_id" UUID,
    "non_striker_after_id" UUID,
    "bowler_after_id" UUID,
    "shot_type" VARCHAR(64),
    "shot_direction" VARCHAR(64),
    "commentary" TEXT,
    "commentary_status" "CommentaryStatus" NOT NULL DEFAULT 'PENDING',
    "commentary_generated_at" TIMESTAMPTZ(3),
    "commentary_model" VARCHAR(120),
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "balls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "predictions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "over_id" UUID NOT NULL,
    "bucket" "PredictionBucket" NOT NULL,
    "status" "PredictionStatus" NOT NULL DEFAULT 'SUBMITTED',
    "points" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_at" TIMESTAMPTZ(3),
    "scored_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "predictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" UUID NOT NULL,
    "match_id" VARCHAR(64) NOT NULL,
    "user_id" UUID NOT NULL,
    "text" VARCHAR(500) NOT NULL,
    "moderation_status" "ModerationStatus" NOT NULL DEFAULT 'PENDING',
    "moderation_category" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approved_at" TIMESTAMPTZ(3),
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "innings_summaries" (
    "id" UUID NOT NULL,
    "innings_id" UUID NOT NULL,
    "status" "SummaryStatus" NOT NULL DEFAULT 'PENDING',
    "summary" TEXT,
    "highlights" JSONB NOT NULL DEFAULT '[]',
    "source_seq" BIGINT,
    "source_facts" JSONB,
    "model_name" VARCHAR(120),
    "generated_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "innings_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "last_used_at" TIMESTAMPTZ(3),

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "match_id" VARCHAR(64) NOT NULL,
    "event_type" "OutboxEventType" NOT NULL,
    "aggregate_id" VARCHAR(128) NOT NULL,
    "idempotency_key" VARCHAR(255) NOT NULL,
    "seq" BIGINT,
    "payload" JSONB NOT NULL,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_at" TIMESTAMPTZ(3),
    "locked_by" VARCHAR(128),
    "published_at" TIMESTAMPTZ(3),
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "teams_name_key" ON "teams"("name");

-- CreateIndex
CREATE UNIQUE INDEX "teams_short_name_key" ON "teams"("short_name");

-- CreateIndex
CREATE INDEX "players_team_id_idx" ON "players"("team_id");

-- CreateIndex
CREATE UNIQUE INDEX "players_team_id_name_key" ON "players"("team_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "players_id_team_id_key" ON "players"("id", "team_id");

-- CreateIndex
CREATE UNIQUE INDEX "matches_current_cycle_id_key" ON "matches"("current_cycle_id");

-- CreateIndex
CREATE INDEX "matches_team_a_id_idx" ON "matches"("team_a_id");

-- CreateIndex
CREATE INDEX "matches_team_b_id_idx" ON "matches"("team_b_id");

-- CreateIndex
CREATE UNIQUE INDEX "matches_current_cycle_id_id_key" ON "matches"("current_cycle_id", "id");

-- CreateIndex
CREATE INDEX "match_cycles_match_id_status_idx" ON "match_cycles"("match_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "match_cycles_match_id_cycle_number_key" ON "match_cycles"("match_id", "cycle_number");

-- CreateIndex
CREATE UNIQUE INDEX "match_cycles_id_match_id_key" ON "match_cycles"("id", "match_id");

-- CreateIndex
CREATE INDEX "match_players_player_id_idx" ON "match_players"("player_id");

-- CreateIndex
CREATE INDEX "match_players_cycle_id_team_id_idx" ON "match_players"("cycle_id", "team_id");

-- CreateIndex
CREATE UNIQUE INDEX "match_players_cycle_id_player_id_key" ON "match_players"("cycle_id", "player_id");

-- CreateIndex
CREATE UNIQUE INDEX "match_players_cycle_id_team_id_batting_position_key" ON "match_players"("cycle_id", "team_id", "batting_position");

-- CreateIndex
CREATE INDEX "innings_cycle_id_status_idx" ON "innings"("cycle_id", "status");

-- CreateIndex
CREATE INDEX "innings_match_id_cycle_id_idx" ON "innings"("match_id", "cycle_id");

-- CreateIndex
CREATE UNIQUE INDEX "innings_cycle_id_innings_number_key" ON "innings"("cycle_id", "innings_number");

-- CreateIndex
CREATE UNIQUE INDEX "innings_id_match_id_key" ON "innings"("id", "match_id");

-- CreateIndex
CREATE INDEX "overs_innings_id_status_over_number_idx" ON "overs"("innings_id", "status", "over_number");

-- CreateIndex
CREATE UNIQUE INDEX "overs_innings_id_over_number_key" ON "overs"("innings_id", "over_number");

-- CreateIndex
CREATE UNIQUE INDEX "overs_id_innings_id_match_id_key" ON "overs"("id", "innings_id", "match_id");

-- CreateIndex
CREATE INDEX "balls_innings_id_seq_idx" ON "balls"("innings_id", "seq" DESC);

-- CreateIndex
CREATE INDEX "balls_innings_id_striker_id_idx" ON "balls"("innings_id", "striker_id");

-- CreateIndex
CREATE INDEX "balls_innings_id_bowler_id_idx" ON "balls"("innings_id", "bowler_id");

-- CreateIndex
CREATE UNIQUE INDEX "balls_match_id_seq_key" ON "balls"("match_id", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "balls_over_id_delivery_number_key" ON "balls"("over_id", "delivery_number");

-- CreateIndex
CREATE INDEX "predictions_over_id_status_idx" ON "predictions"("over_id", "status");

-- CreateIndex
CREATE INDEX "predictions_user_id_created_at_idx" ON "predictions"("user_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "predictions_user_id_over_id_key" ON "predictions"("user_id", "over_id");

-- CreateIndex
CREATE INDEX "chat_messages_user_id_created_at_idx" ON "chat_messages"("user_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "innings_summaries_innings_id_key" ON "innings_summaries"("innings_id");

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");

-- CreateIndex
CREATE UNIQUE INDEX "outbox_events_idempotency_key_key" ON "outbox_events"("idempotency_key");

-- CreateIndex
CREATE INDEX "outbox_events_match_id_seq_idx" ON "outbox_events"("match_id", "seq");

-- AddForeignKey
ALTER TABLE "players" ADD CONSTRAINT "players_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_team_a_id_fkey" FOREIGN KEY ("team_a_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_team_b_id_fkey" FOREIGN KEY ("team_b_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_current_cycle_id_id_fkey" FOREIGN KEY ("current_cycle_id", "id") REFERENCES "match_cycles"("id", "match_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_cycles" ADD CONSTRAINT "match_cycles_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_cycles" ADD CONSTRAINT "match_cycles_toss_winner_team_id_fkey" FOREIGN KEY ("toss_winner_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_cycles" ADD CONSTRAINT "match_cycles_first_batting_team_id_fkey" FOREIGN KEY ("first_batting_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_cycles" ADD CONSTRAINT "match_cycles_winner_team_id_fkey" FOREIGN KEY ("winner_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "match_cycles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_player_id_team_id_fkey" FOREIGN KEY ("player_id", "team_id") REFERENCES "players"("id", "team_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings" ADD CONSTRAINT "innings_cycle_id_match_id_fkey" FOREIGN KEY ("cycle_id", "match_id") REFERENCES "match_cycles"("id", "match_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings" ADD CONSTRAINT "innings_batting_team_id_fkey" FOREIGN KEY ("batting_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings" ADD CONSTRAINT "innings_bowling_team_id_fkey" FOREIGN KEY ("bowling_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings" ADD CONSTRAINT "innings_striker_id_fkey" FOREIGN KEY ("striker_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings" ADD CONSTRAINT "innings_non_striker_id_fkey" FOREIGN KEY ("non_striker_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings" ADD CONSTRAINT "innings_current_bowler_id_fkey" FOREIGN KEY ("current_bowler_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "overs" ADD CONSTRAINT "overs_innings_id_match_id_fkey" FOREIGN KEY ("innings_id", "match_id") REFERENCES "innings"("id", "match_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "overs" ADD CONSTRAINT "overs_bowler_id_fkey" FOREIGN KEY ("bowler_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_innings_id_match_id_fkey" FOREIGN KEY ("innings_id", "match_id") REFERENCES "innings"("id", "match_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_over_id_innings_id_match_id_fkey" FOREIGN KEY ("over_id", "innings_id", "match_id") REFERENCES "overs"("id", "innings_id", "match_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_striker_id_fkey" FOREIGN KEY ("striker_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_non_striker_id_fkey" FOREIGN KEY ("non_striker_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_bowler_id_fkey" FOREIGN KEY ("bowler_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_dismissed_player_id_fkey" FOREIGN KEY ("dismissed_player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_fielder_id_fkey" FOREIGN KEY ("fielder_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_striker_after_id_fkey" FOREIGN KEY ("striker_after_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_non_striker_after_id_fkey" FOREIGN KEY ("non_striker_after_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_bowler_after_id_fkey" FOREIGN KEY ("bowler_after_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_over_id_fkey" FOREIGN KEY ("over_id") REFERENCES "overs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings_summaries" ADD CONSTRAINT "innings_summaries_innings_id_fkey" FOREIGN KEY ("innings_id") REFERENCES "innings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ============================================================================
-- PostgreSQL-Specific Constraints, Partial/Functional Indexes, and Triggers
-- ============================================================================

-- Users: case-insensitive email uniqueness and non-blank checks
CREATE UNIQUE INDEX "users_email_lower_uq" ON "users" (LOWER("email"));
ALTER TABLE "users" ADD CONSTRAINT "users_name_not_blank_chk" CHECK (LENGTH(BTRIM("name")) > 0);
ALTER TABLE "users" ADD CONSTRAINT "users_email_not_blank_chk" CHECK (LENGTH(BTRIM("email")) > 0);

-- Players: positive batting position and non-negative jersey number
ALTER TABLE "players" ADD CONSTRAINT "players_default_batting_position_chk" CHECK ("default_batting_position" > 0);
ALTER TABLE "players" ADD CONSTRAINT "players_jersey_number_chk" CHECK ("jersey_number" IS NULL OR "jersey_number" >= 0);

-- Matches: distinct teams, non-negative sequence, positive limits, demo <= 3000ms
ALTER TABLE "matches" ADD CONSTRAINT "matches_teams_differ_chk" CHECK ("team_a_id" <> "team_b_id");
ALTER TABLE "matches" ADD CONSTRAINT "matches_current_seq_non_neg_chk" CHECK ("current_seq" >= 0);
ALTER TABLE "matches" ADD CONSTRAINT "matches_overs_per_innings_pos_chk" CHECK ("overs_per_innings" > 0);
ALTER TABLE "matches" ADD CONSTRAINT "matches_balls_per_over_pos_chk" CHECK ("balls_per_over" > 0);
ALTER TABLE "matches" ADD CONSTRAINT "matches_simulation_interval_pos_chk" CHECK ("simulation_interval_ms" > 0);
ALTER TABLE "matches" ADD CONSTRAINT "matches_demo_interval_max_chk" CHECK (NOT "is_demo" OR "simulation_interval_ms" <= 3000);

-- Match Cycles: single LIVE cycle per match and sequence/cycle invariants
CREATE UNIQUE INDEX "match_cycles_one_live_per_match_uq" ON "match_cycles" ("match_id") WHERE "status" = 'LIVE';
ALTER TABLE "match_cycles" ADD CONSTRAINT "match_cycles_number_pos_chk" CHECK ("cycle_number" > 0);
ALTER TABLE "match_cycles" ADD CONSTRAINT "match_cycles_innings_num_chk" CHECK ("current_innings_number" IN (1, 2));
ALTER TABLE "match_cycles" ADD CONSTRAINT "match_cycles_start_seq_pos_chk" CHECK ("start_seq" IS NULL OR "start_seq" > 0);
ALTER TABLE "match_cycles" ADD CONSTRAINT "match_cycles_end_seq_ge_start_chk" CHECK ("end_seq" IS NULL OR ("start_seq" IS NOT NULL AND "end_seq" >= "start_seq"));

-- Match Players: playing XI batting position 1..11 and participating team check trigger
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_batting_pos_range_chk" CHECK ("batting_position" >= 1 AND "batting_position" <= 11);

CREATE OR REPLACE FUNCTION validate_match_player_team()
RETURNS TRIGGER AS $$
DECLARE
  v_team_a UUID;
  v_team_b UUID;
BEGIN
  SELECT m.team_a_id, m.team_b_id
    INTO v_team_a, v_team_b
  FROM match_cycles mc
  INNER JOIN matches m ON m.id = mc.match_id
  WHERE mc.id = NEW.cycle_id;

  IF v_team_a IS NULL THEN
    RAISE EXCEPTION 'MatchCycle % does not exist', NEW.cycle_id;
  END IF;

  IF NEW.team_id <> v_team_a AND NEW.team_id <> v_team_b THEN
    RAISE EXCEPTION 'Player team % does not participate in match for cycle %', NEW.team_id, NEW.cycle_id
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_validate_match_player_team
BEFORE INSERT OR UPDATE ON "match_players"
FOR EACH ROW EXECUTE FUNCTION validate_match_player_team();

-- Innings: single LIVE innings per cycle, scoring bounds, and playing XI trigger
CREATE UNIQUE INDEX "innings_one_live_per_cycle_uq" ON "innings" ("cycle_id") WHERE "status" = 'LIVE';
ALTER TABLE "innings" ADD CONSTRAINT "innings_number_range_chk" CHECK ("innings_number" IN (1, 2));
ALTER TABLE "innings" ADD CONSTRAINT "innings_runs_non_neg_chk" CHECK ("total_runs" >= 0);
ALTER TABLE "innings" ADD CONSTRAINT "innings_wickets_range_chk" CHECK ("wickets" >= 0 AND "wickets" <= 10);
ALTER TABLE "innings" ADD CONSTRAINT "innings_legal_balls_non_neg_chk" CHECK ("legal_balls" >= 0);
ALTER TABLE "innings" ADD CONSTRAINT "innings_total_deliveries_ge_legal_chk" CHECK ("total_deliveries" >= "legal_balls");
ALTER TABLE "innings" ADD CONSTRAINT "innings_extras_non_neg_chk" CHECK ("wides" >= 0 AND "no_balls" >= 0 AND "byes" >= 0 AND "leg_byes" >= 0);
ALTER TABLE "innings" ADD CONSTRAINT "innings_teams_differ_chk" CHECK ("batting_team_id" <> "bowling_team_id");
ALTER TABLE "innings" ADD CONSTRAINT "innings_strikers_differ_chk" CHECK ("striker_id" IS NULL OR "non_striker_id" IS NULL OR "striker_id" <> "non_striker_id");
ALTER TABLE "innings" ADD CONSTRAINT "innings_target_valid_chk" CHECK ("target" IS NULL OR ("innings_number" = 2 AND "target" > 0));
ALTER TABLE "innings" ADD CONSTRAINT "innings_next_batter_pos_chk" CHECK ("next_batter_position" >= 1 AND "next_batter_position" <= 12);

CREATE OR REPLACE FUNCTION validate_innings_players()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.striker_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM match_players mp
    WHERE mp.cycle_id = NEW.cycle_id AND mp.player_id = NEW.striker_id AND mp.team_id = NEW.batting_team_id
  ) THEN
    RAISE EXCEPTION 'Striker % is not in batting team playing XI for cycle %', NEW.striker_id, NEW.cycle_id
      USING ERRCODE = '23514';
  END IF;

  IF NEW.non_striker_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM match_players mp
    WHERE mp.cycle_id = NEW.cycle_id AND mp.player_id = NEW.non_striker_id AND mp.team_id = NEW.batting_team_id
  ) THEN
    RAISE EXCEPTION 'Non-striker % is not in batting team playing XI for cycle %', NEW.non_striker_id, NEW.cycle_id
      USING ERRCODE = '23514';
  END IF;

  IF NEW.current_bowler_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM match_players mp
    WHERE mp.cycle_id = NEW.cycle_id AND mp.player_id = NEW.current_bowler_id AND mp.team_id = NEW.bowling_team_id
  ) THEN
    RAISE EXCEPTION 'Bowler % is not in bowling team playing XI for cycle %', NEW.current_bowler_id, NEW.cycle_id
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_validate_innings_players
BEFORE INSERT OR UPDATE ON "innings"
FOR EACH ROW EXECUTE FUNCTION validate_innings_players();

-- Overs: single IN_PROGRESS over per innings and ball/run checks
CREATE UNIQUE INDEX "overs_one_in_progress_per_innings_uq" ON "overs" ("innings_id") WHERE "status" = 'IN_PROGRESS';
ALTER TABLE "overs" ADD CONSTRAINT "overs_number_pos_chk" CHECK ("over_number" > 0);
ALTER TABLE "overs" ADD CONSTRAINT "overs_runs_non_neg_chk" CHECK ("total_runs" >= 0);
ALTER TABLE "overs" ADD CONSTRAINT "overs_legal_balls_range_chk" CHECK ("legal_balls" >= 0 AND "legal_balls" <= 6);
ALTER TABLE "overs" ADD CONSTRAINT "overs_total_deliveries_ge_legal_chk" CHECK ("total_deliveries" >= "legal_balls");
ALTER TABLE "overs" ADD CONSTRAINT "overs_wickets_non_neg_chk" CHECK ("wickets" >= 0);

-- Balls: partial unique legal ball index, commentary job index, and scoring invariants
CREATE UNIQUE INDEX "balls_over_legal_ball_uq" ON "balls" ("over_id", "legal_ball_number") WHERE "legal_ball_number" IS NOT NULL;
CREATE INDEX "balls_commentary_pending_idx" ON "balls" ("commentary_status", "occurred_at") WHERE "commentary_status" IN ('PENDING', 'FAILED');
ALTER TABLE "balls" ADD CONSTRAINT "balls_seq_pos_chk" CHECK ("seq" > 0);
ALTER TABLE "balls" ADD CONSTRAINT "balls_delivery_number_pos_chk" CHECK ("delivery_number" > 0);
ALTER TABLE "balls" ADD CONSTRAINT "balls_legal_ball_number_range_chk" CHECK ("legal_ball_number" IS NULL OR ("legal_ball_number" >= 1 AND "legal_ball_number" <= 6));
ALTER TABLE "balls" ADD CONSTRAINT "balls_runs_non_neg_chk" CHECK ("runs_off_bat" >= 0 AND "wide_runs" >= 0 AND "no_ball_runs" >= 0 AND "bye_runs" >= 0 AND "leg_bye_runs" >= 0);
ALTER TABLE "balls" ADD CONSTRAINT "balls_total_runs_sum_chk" CHECK ("total_runs" = "runs_off_bat" + "wide_runs" + "no_ball_runs" + "bye_runs" + "leg_bye_runs");
ALTER TABLE "balls" ADD CONSTRAINT "balls_wide_no_ball_exclusive_chk" CHECK (NOT ("wide_runs" > 0 AND "no_ball_runs" > 0));
ALTER TABLE "balls" ADD CONSTRAINT "balls_wide_no_bat_runs_chk" CHECK (NOT ("wide_runs" > 0 AND "runs_off_bat" > 0));
ALTER TABLE "balls" ADD CONSTRAINT "balls_byes_leg_byes_exclusive_chk" CHECK (NOT ("bye_runs" > 0 AND "leg_bye_runs" > 0));
ALTER TABLE "balls" ADD CONSTRAINT "balls_bat_runs_no_byes_chk" CHECK (NOT ("runs_off_bat" > 0 AND ("bye_runs" > 0 OR "leg_bye_runs" > 0)));
ALTER TABLE "balls" ADD CONSTRAINT "balls_legality_consistency_chk" CHECK (
  (("wide_runs" > 0 OR "no_ball_runs" > 0) AND "is_legal" = FALSE AND "legal_ball_number" IS NULL)
  OR ("wide_runs" = 0 AND "no_ball_runs" = 0 AND "is_legal" = TRUE AND "legal_ball_number" IS NOT NULL)
);
ALTER TABLE "balls" ADD CONSTRAINT "balls_wicket_consistency_chk" CHECK (
  ("is_wicket" = TRUE AND "wicket_type" IS NOT NULL AND "dismissed_player_id" IS NOT NULL)
  OR ("is_wicket" = FALSE AND "wicket_type" IS NULL AND "dismissed_player_id" IS NULL AND "fielder_id" IS NULL AND "credited_to_bowler" = FALSE)
);
ALTER TABLE "balls" ADD CONSTRAINT "balls_strikers_differ_chk" CHECK ("striker_id" <> "non_striker_id");
ALTER TABLE "balls" ADD CONSTRAINT "balls_snapshots_valid_chk" CHECK ("innings_runs_after" >= 0 AND "innings_wickets_after" >= 0 AND "innings_wickets_after" <= 10 AND "innings_legal_balls_after" >= 0);

-- Predictions: scored aggregation index, valid points, and scoring consistency
CREATE INDEX "predictions_scored_agg_idx" ON "predictions" ("over_id", "user_id", "points") WHERE "status" = 'SCORED';
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_points_valid_chk" CHECK ("points" IS NULL OR "points" IN (0, 3, 10));
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_scored_consistency_chk" CHECK (
  ("status" = 'SCORED' AND "points" IS NOT NULL AND "scored_at" IS NOT NULL)
  OR ("status" <> 'SCORED' AND "points" IS NULL AND "scored_at" IS NULL)
);

-- Chat Messages: approved history index, non-blank and max length checks
CREATE INDEX "chat_messages_approved_latest_idx" ON "chat_messages" ("match_id", "created_at" DESC) WHERE "moderation_status" = 'APPROVED' AND "deleted_at" IS NULL;
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_text_not_blank_chk" CHECK (LENGTH(BTRIM("text")) > 0);
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_text_max_len_chk" CHECK (CHAR_LENGTH("text") <= 500);

-- Innings Summaries: completed summary must include non-empty summary and exactly 3 non-empty highlight strings
ALTER TABLE "innings_summaries" ADD CONSTRAINT "innings_summaries_completed_valid_chk" CHECK (
  "status" <> 'COMPLETED'
  OR (
    "summary" IS NOT NULL
    AND LENGTH(BTRIM("summary")) > 0
    AND jsonb_typeof("highlights") = 'array'
    AND jsonb_array_length("highlights") = 3
    AND jsonb_typeof("highlights"->0) = 'string'
    AND jsonb_typeof("highlights"->1) = 'string'
    AND jsonb_typeof("highlights"->2) = 'string'
    AND LENGTH(BTRIM("highlights"->>0)) > 0
    AND LENGTH(BTRIM("highlights"->>1)) > 0
    AND LENGTH(BTRIM("highlights"->>2)) > 0
  )
);

-- Push Subscriptions: active user lookup index
CREATE INDEX "push_subscriptions_active_idx" ON "push_subscriptions" ("user_id") WHERE "enabled" = TRUE;

-- Outbox Events: pending retrieval index, non-negative attempts, positive seq, publishedAt rule
CREATE INDEX "outbox_events_pending_idx" ON "outbox_events" ("available_at", "created_at") WHERE "status" IN ('PENDING', 'FAILED');
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_attempts_non_neg_chk" CHECK ("attempts" >= 0);
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_seq_pos_chk" CHECK ("seq" IS NULL OR "seq" > 0);
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_published_at_chk" CHECK (
  ("status" = 'PUBLISHED' AND "published_at" IS NOT NULL)
  OR ("status" <> 'PUBLISHED')
);
