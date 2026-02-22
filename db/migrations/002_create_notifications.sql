-- ============================================================
-- Migration: 002_create_notifications
-- Creates the notifications table with a unique (user_id, event_id)
-- constraint to prevent duplicate notifications and an index
-- for fast unread-notification queries.
-- ============================================================

CREATE TABLE IF NOT EXISTS notifications (
  id         UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),

  -- User identifier as TEXT (no FK — keeps table standalone)
  user_id    TEXT        NOT NULL,

  -- MongoDB event _id stored as text (no cross-DB FK possible)
  event_id   TEXT        NOT NULL,

  -- Human-readable notification message
  message    TEXT        NOT NULL,

  -- Read / unread state
  is_read    BOOLEAN     NOT NULL DEFAULT FALSE,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Indices ──────────────────────────────────────────────────

-- Idempotent: one notification per user+event pair
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_user_event
  ON notifications (user_id, event_id);

-- Fast lookup of unread notifications for a given user
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON notifications (user_id, is_read)
  WHERE is_read = FALSE;

-- General fetch by user ordered by recency
CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON notifications (user_id, created_at DESC);
