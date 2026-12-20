-- Shared, durable phone pairing sessions. Tokens are stored only as SHA-256 digests.
CREATE TABLE IF NOT EXISTS mobile_pairing_sessions (
  pair_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  purpose TEXT NOT NULL,
  pair_hash TEXT UNIQUE,
  device_hash TEXT UNIQUE,
  expires_at REAL NOT NULL,
  device_expires_at REAL,
  device_label TEXT,
  connected_at REAL,
  latest_json TEXT,
  samples_json TEXT NOT NULL DEFAULT '[]',
  last_telemetry_sequence INTEGER NOT NULL DEFAULT -1,
  last_captured_at_ms INTEGER,
  control_json TEXT
);
CREATE INDEX IF NOT EXISTS ix_mobile_pairing_owner ON mobile_pairing_sessions(owner_id);
CREATE INDEX IF NOT EXISTS ix_mobile_pairing_expiry ON mobile_pairing_sessions(expires_at, device_expires_at);
