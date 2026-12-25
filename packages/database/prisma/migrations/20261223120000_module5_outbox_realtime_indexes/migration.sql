-- Module 5: Partial indexes for low-latency realtime outbox claiming and lease recovery

CREATE INDEX IF NOT EXISTS "outbox_events_realtime_claim_idx"
  ON "outbox_events" ("event_type", "available_at", "created_at")
  WHERE "status" IN ('PENDING', 'FAILED');

CREATE INDEX IF NOT EXISTS "outbox_events_processing_lease_idx"
  ON "outbox_events" ("locked_at")
  WHERE "status" = 'PROCESSING';
