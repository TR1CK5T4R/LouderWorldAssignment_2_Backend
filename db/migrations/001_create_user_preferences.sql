-- ============================================================
-- Migration: 001_create_user_preferences
-- Creates the user_preferences table with JSONB fields,
-- a float8[] embedding vector column, TEXT primary user_id
-- (no FK to users — user IDs come from auth tokens/demo IDs),
-- and an auto-updated_at trigger.
-- ============================================================

-- Enable UUID generation function
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── Table ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS user_preferences (
  id                   UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),

  -- User identifier as TEXT (e.g. "demo-user-123" or a UUID from the auth provider).
  -- No FK to a users table — keeps this table standalone.
  user_id              TEXT          NOT NULL,

  -- Structured preference fields (mirrors preferenceExtractor.js output)
  genres               JSONB         NOT NULL DEFAULT '[]'::jsonb,
  budget               INTEGER       NOT NULL DEFAULT 0  CHECK (budget >= 0),
  preferred_dates      JSONB         NOT NULL DEFAULT '[]'::jsonb,
  location_preference  TEXT          NOT NULL DEFAULT 'any',
  crowd_type           TEXT          NOT NULL DEFAULT 'any',

  -- Optional float array for embedding vectors (e.g. from sentence-transformers).
  -- Can be migrated to pgvector's vector type later without API changes.
  embedding_vector     FLOAT8[]      DEFAULT NULL,

  created_at           TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ── Indices ──────────────────────────────────────────────────

-- One preference record per user (enforces UPSERT uniqueness)
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_preferences_user_id
  ON user_preferences (user_id);

-- GIN index for efficient JSONB containment queries on genres
-- e.g. WHERE genres @> '["jazz"]'
CREATE INDEX IF NOT EXISTS idx_user_preferences_genres
  ON user_preferences USING GIN (genres);

-- ── Auto-update trigger for updated_at ───────────────────────

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_user_preferences_updated_at ON user_preferences;

CREATE TRIGGER trg_user_preferences_updated_at
  BEFORE UPDATE ON user_preferences
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
