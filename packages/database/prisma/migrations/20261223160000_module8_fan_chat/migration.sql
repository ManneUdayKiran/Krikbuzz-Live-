-- Module 8: Real-Time Fan Chat sequences, replies, idempotency & dedicated outbox index

-- Create dedicated per-match chat sequence counter table (isolated from matches.current_seq lock)
CREATE TABLE "match_chat_counters" (
    "match_id" VARCHAR(64) NOT NULL,
    "last_chat_seq" BIGINT NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_chat_counters_pkey" PRIMARY KEY ("match_id"),
    CONSTRAINT "match_chat_counters_seq_non_neg_chk" CHECK ("last_chat_seq" >= 0),
    CONSTRAINT "match_chat_counters_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Extend chat_messages with durable per-match sequence, optional reply target, and optional idempotency key
ALTER TABLE "chat_messages"
  ADD COLUMN "chat_seq" BIGINT,
  ADD COLUMN "reply_to_id" UUID,
  ADD COLUMN "client_message_id" VARCHAR(64);

-- Preserve any pre-existing test/seed rows safely by backfilling chat_seq chronologically per match
WITH numbered AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (PARTITION BY "match_id" ORDER BY "created_at" ASC, "id" ASC) AS seq_num
  FROM "chat_messages"
)
UPDATE "chat_messages" AS cm
SET "chat_seq" = numbered.seq_num
FROM numbered
WHERE cm."id" = numbered."id"
  AND cm."chat_seq" IS NULL;

INSERT INTO "match_chat_counters" ("match_id", "last_chat_seq", "updated_at")
SELECT
  m."id",
  COALESCE(MAX(cm."chat_seq"), 0),
  CURRENT_TIMESTAMP
FROM "matches" m
LEFT JOIN "chat_messages" cm ON cm."match_id" = m."id"
GROUP BY m."id"
ON CONFLICT ("match_id") DO NOTHING;

CREATE SEQUENCE "chat_messages_chat_seq_seq";

ALTER TABLE "chat_messages"
  ALTER COLUMN "chat_seq" SET NOT NULL,
  ALTER COLUMN "chat_seq" SET DEFAULT nextval('"chat_messages_chat_seq_seq"');

SELECT setval(
  '"chat_messages_chat_seq_seq"',
  GREATEST(COALESCE((SELECT MAX("chat_seq") FROM "chat_messages"), 0), 1)
);

ALTER SEQUENCE "chat_messages_chat_seq_seq" OWNED BY "chat_messages"."chat_seq";

ALTER TABLE "chat_messages"
  ADD CONSTRAINT "chat_messages_chat_seq_pos_chk" CHECK ("chat_seq" > 0),
  ADD CONSTRAINT "chat_messages_no_self_reply_chk" CHECK ("reply_to_id" IS NULL OR "reply_to_id" <> "id"),
  ADD CONSTRAINT "chat_messages_reply_to_id_fkey" FOREIGN KEY ("reply_to_id") REFERENCES "chat_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "chat_messages_match_id_chat_seq_key"
  ON "chat_messages"("match_id", "chat_seq");

CREATE UNIQUE INDEX "chat_messages_user_id_match_id_client_message_id_key"
  ON "chat_messages"("user_id", "match_id", "client_message_id");

CREATE INDEX "chat_messages_approved_seq_idx"
  ON "chat_messages"("match_id", "chat_seq" DESC)
  WHERE "moderation_status" = 'APPROVED' AND "deleted_at" IS NULL;

CREATE INDEX "chat_messages_reply_to_id_idx"
  ON "chat_messages"("reply_to_id");

CREATE INDEX "outbox_events_chat_worker_idx"
  ON "outbox_events"("available_at", "created_at")
  WHERE "event_type" = 'CHAT_APPROVED';
