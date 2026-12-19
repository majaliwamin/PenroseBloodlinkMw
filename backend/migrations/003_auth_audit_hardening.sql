ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE audit_log ADD COLUMN previous_hash TEXT;
ALTER TABLE audit_log ADD COLUMN entry_hash TEXT;

CREATE TABLE audit_chain_state (
  id INTEGER PRIMARY KEY,
  last_hash TEXT NOT NULL DEFAULT ''
);
INSERT INTO audit_chain_state (id, last_hash) VALUES (1, '');

CREATE TABLE login_attempts (
  ip_fingerprint TEXT PRIMARY KEY,
  window_started REAL NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
