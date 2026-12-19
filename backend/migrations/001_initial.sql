-- 001_initial.sql
-- Portable schema: TEXT / INTEGER / REAL only, so the same migration runs on SQLite (local demo)
-- and PostgreSQL (production target). Primary keys are application-generated TEXT IDs.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL,
  hospital_id TEXT,
  password_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  initials TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hospitals (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  district TEXT NOT NULL DEFAULT '',
  level TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  lat REAL NOT NULL DEFAULT 0,
  lng REAL NOT NULL DEFAULT 0,
  map_x REAL NOT NULL DEFAULT 0.5,
  map_y REAL NOT NULL DEFAULT 0.5,
  has_cold_storage INTEGER NOT NULL DEFAULT 0,
  cold_storage_note TEXT NOT NULL DEFAULT '',
  services TEXT NOT NULL DEFAULT '',
  connected INTEGER NOT NULL DEFAULT 1,
  registered_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS blood_units (
  id TEXT PRIMARY KEY,
  unit_code TEXT NOT NULL UNIQUE,
  product TEXT NOT NULL,
  blood_group TEXT NOT NULL,
  volume_ml INTEGER NOT NULL DEFAULT 0,
  collected_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'AVAILABLE',
  location_type TEXT NOT NULL DEFAULT 'BANK',
  location_id TEXT NOT NULL DEFAULT 'BANK-BT',
  location_name TEXT NOT NULL DEFAULT 'Blood Bank (Blantyre)',
  created_at TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS unit_events (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL,
  at TEXT NOT NULL,
  event_type TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS delivery_requests (
  id TEXT PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  hospital_id TEXT NOT NULL,
  product TEXT NOT NULL,
  units_requested INTEGER NOT NULL,
  urgency TEXT NOT NULL DEFAULT 'ROUTINE',
  needed_by TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'REQUESTED',
  notes TEXT NOT NULL DEFAULT '',
  requested_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  reviewed_by TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT NOT NULL DEFAULT '',
  review_note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS aircraft (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  manufacturer TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'STANDBY',
  battery_pct INTEGER NOT NULL DEFAULT 0,
  firmware TEXT NOT NULL DEFAULT '',
  adapter TEXT NOT NULL DEFAULT 'demo',
  total_flight_minutes INTEGER NOT NULL DEFAULT 0,
  cycles INTEGER NOT NULL DEFAULT 0,
  last_maintenance TEXT NOT NULL DEFAULT '',
  next_maintenance_due TEXT NOT NULL DEFAULT '',
  payload_serial TEXT NOT NULL DEFAULT '',
  approvals_json TEXT NOT NULL DEFAULT '{}',
  lat REAL NOT NULL DEFAULT 0,
  lng REAL NOT NULL DEFAULT 0,
  altitude_m REAL NOT NULL DEFAULT 0,
  speed_kmh REAL NOT NULL DEFAULT 0,
  heading_deg REAL NOT NULL DEFAULT 0,
  last_seen TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS compartments (
  id TEXT PRIMARY KEY,
  aircraft_id TEXT NOT NULL,
  code TEXT NOT NULL,
  label TEXT NOT NULL,
  product TEXT NOT NULL,
  sensor_id TEXT NOT NULL,
  sensor_model TEXT NOT NULL DEFAULT '',
  min_c REAL NOT NULL,
  max_c REAL NOT NULL,
  target_c REAL NOT NULL DEFAULT 0,
  current_temp_c REAL,
  sensor_connected INTEGER NOT NULL DEFAULT 1,
  last_reading_at TEXT NOT NULL DEFAULT '',
  agitation INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS compartment_readings (
  id TEXT PRIMARY KEY,
  compartment_id TEXT NOT NULL,
  at TEXT NOT NULL,
  temp_c REAL,
  sensor_connected INTEGER NOT NULL DEFAULT 1,
  source TEXT NOT NULL DEFAULT 'demo'
);

CREATE TABLE IF NOT EXISTS missions (
  id TEXT PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  request_id TEXT NOT NULL DEFAULT '',
  aircraft_id TEXT NOT NULL DEFAULT '',
  origin_id TEXT NOT NULL,
  destination_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PLANNED',
  priority TEXT NOT NULL DEFAULT 'ROUTINE',
  distance_km REAL NOT NULL DEFAULT 0,
  eta_min INTEGER NOT NULL DEFAULT 0,
  progress REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  approved_by TEXT NOT NULL DEFAULT '',
  dispatched_at TEXT NOT NULL DEFAULT '',
  launched_at TEXT NOT NULL DEFAULT '',
  completed_at TEXT NOT NULL DEFAULT '',
  is_demo INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS mission_units (
  mission_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  compartment_code TEXT NOT NULL DEFAULT 'C1',
  PRIMARY KEY (mission_id, unit_id)
);

CREATE TABLE IF NOT EXISTS mission_events (
  id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL,
  at TEXT NOT NULL,
  event_type TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  category TEXT NOT NULL DEFAULT 'system',
  title TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  source_ref TEXT NOT NULL DEFAULT '',
  read INTEGER NOT NULL DEFAULT 0,
  acknowledged_by TEXT NOT NULL DEFAULT '',
  acknowledged_at TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  actor_id TEXT NOT NULL DEFAULT '',
  actor_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  entity TEXT NOT NULL DEFAULT '',
  entity_id TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT ''
);
