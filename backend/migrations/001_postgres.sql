CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS tourist_accounts (
  tourist_id TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  updated_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS tourist_sessions (
  token_hash TEXT PRIMARY KEY,
  tourist_id TEXT NOT NULL REFERENCES tourist_accounts(tourist_id),
  expires_at DOUBLE PRECISION NOT NULL,
  refresh_token_hash TEXT,
  refresh_expires_at DOUBLE PRECISION
);

CREATE TABLE IF NOT EXISTS tourist_trips (
  trip_id TEXT PRIMARY KEY,
  tourist_id TEXT NOT NULL REFERENCES tourist_accounts(tourist_id),
  payload JSONB NOT NULL,
  updated_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS tourist_events (
  event_id TEXT PRIMARY KEY,
  tourist_id TEXT NOT NULL,
  accepted_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS tourist_event_log (
  event_id TEXT PRIMARY KEY,
  tourist_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  occurred_at TIMESTAMPTZ,
  accepted_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS tourist_outbox (
    event_id TEXT PRIMARY KEY,
    tourist_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    payload JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at DOUBLE PRECISION NOT NULL,
    created_at DOUBLE PRECISION NOT NULL,
    updated_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS incidents (
  incident_id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  updated_at DOUBLE PRECISION NOT NULL,
  payload JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS response_units (
  unit_id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  payload JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_incidents_status_updated
  ON incidents (status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_event_log_tourist_time
  ON tourist_event_log (tourist_id, accepted_at DESC);
