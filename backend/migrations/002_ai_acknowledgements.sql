-- 002_ai_acknowledgements.sql
-- AI advisory acknowledgements and query indexes.

CREATE TABLE IF NOT EXISTS ai_acknowledgements (
  id TEXT PRIMARY KEY,
  insight_key TEXT NOT NULL,
  at TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_units_status ON blood_units (status);
CREATE INDEX IF NOT EXISTS idx_unit_events_unit ON unit_events (unit_id, at);
CREATE INDEX IF NOT EXISTS idx_readings_compartment ON compartment_readings (compartment_id, at);
CREATE INDEX IF NOT EXISTS idx_alerts_at ON alerts (at);
CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log (at);
CREATE INDEX IF NOT EXISTS idx_missions_status ON missions (status);
CREATE INDEX IF NOT EXISTS idx_mission_events_mission ON mission_events (mission_id, at);
