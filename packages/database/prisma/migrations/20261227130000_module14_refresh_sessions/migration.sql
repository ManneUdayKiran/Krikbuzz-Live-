-- Module 14 (Auth Persistence Fix): Refresh Sessions for HTTP-only Cookie Rotation & Multi-Instance Validation

CREATE TABLE IF NOT EXISTS "refresh_sessions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "token_hash" VARCHAR(128) NOT NULL,
  "family_id" UUID NOT NULL,
  "replaced_by_id" UUID,
  "revoked_reason" VARCHAR(64),
  "user_agent" VARCHAR(255),
  "ip_address" VARCHAR(64),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "absolute_expires_at" TIMESTAMPTZ(3) NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "last_used_at" TIMESTAMPTZ(3),
  "revoked_at" TIMESTAMPTZ(3),
  CONSTRAINT "refresh_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "refresh_sessions_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "refresh_sessions_token_hash_key"
  ON "refresh_sessions" ("token_hash");

CREATE INDEX IF NOT EXISTS "refresh_sessions_user_id_revoked_at_expires_at_idx"
  ON "refresh_sessions" ("user_id", "revoked_at", "expires_at");

CREATE INDEX IF NOT EXISTS "refresh_sessions_family_id_idx"
  ON "refresh_sessions" ("family_id");

CREATE INDEX IF NOT EXISTS "refresh_sessions_expires_at_idx"
  ON "refresh_sessions" ("expires_at");
