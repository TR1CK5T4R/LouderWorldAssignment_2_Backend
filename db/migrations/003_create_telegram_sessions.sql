-- ============================================================
-- Migration: 003_create_telegram_sessions
-- Maps Telegram chat.id (BIGINT) to internal system UUID.
-- Enables persistent session tracking across bot restarts.
-- ============================================================

CREATE TABLE IF NOT EXISTS telegram_sessions (
  id            UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),

  -- Telegram's stable numeric chat ID (unique per user)
  telegram_id   BIGINT      NOT NULL UNIQUE,

  -- Our system's userId — maps to user_preferences.user_id
  internal_uuid UUID        NOT NULL UNIQUE DEFAULT uuid_generate_v4(),

  -- Optional Telegram profile info (display only)
  username      TEXT,        -- @handle, may be null
  first_name    TEXT,

  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Fast lookup by telegram_id (used on every message)
CREATE INDEX IF NOT EXISTS idx_telegram_sessions_telegram_id
  ON telegram_sessions (telegram_id);
