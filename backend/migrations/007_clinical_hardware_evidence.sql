-- 007_clinical_hardware_evidence.sql
-- Additive evidence model. No clinical thresholds or device states are assumed to be validated.
ALTER TABLE blood_units ADD COLUMN donation_id TEXT NOT NULL DEFAULT '';
ALTER TABLE blood_units ADD COLUMN component_id TEXT NOT NULL DEFAULT '';
ALTER TABLE blood_units ADD COLUMN collection_site_id TEXT NOT NULL DEFAULT '';
ALTER TABLE blood_units ADD COLUMN collection_method TEXT NOT NULL DEFAULT '';
ALTER TABLE blood_units ADD COLUMN processing_details TEXT NOT NULL DEFAULT '';
ALTER TABLE blood_units ADD COLUMN screening_status TEXT NOT NULL DEFAULT 'NOT_RECORDED';
ALTER TABLE blood_units ADD COLUMN quality_control_status TEXT NOT NULL DEFAULT 'NOT_RECORDED';
ALTER TABLE blood_units ADD COLUMN release_status TEXT NOT NULL DEFAULT 'NOT_RELEASED';
ALTER TABLE blood_units ADD COLUMN released_by TEXT NOT NULL DEFAULT '';
ALTER TABLE blood_units ADD COLUMN released_at TEXT NOT NULL DEFAULT '';
ALTER TABLE blood_units ADD COLUMN quarantine_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE blood_units ADD COLUMN final_disposition TEXT NOT NULL DEFAULT '';

ALTER TABLE aircraft ADD COLUMN registration_number TEXT NOT NULL DEFAULT '';
ALTER TABLE aircraft ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'NOT_VERIFIED';
ALTER TABLE aircraft ADD COLUMN maintenance_status TEXT NOT NULL DEFAULT 'NOT_VERIFIED';
ALTER TABLE aircraft ADD COLUMN battery_health_pct REAL;
ALTER TABLE aircraft ADD COLUMN max_payload_g REAL;
ALTER TABLE aircraft ADD COLUMN max_range_km REAL;
ALTER TABLE aircraft ADD COLUMN registration_evidence_ref TEXT NOT NULL DEFAULT '';
ALTER TABLE aircraft ADD COLUMN approval_evidence_ref TEXT NOT NULL DEFAULT '';
ALTER TABLE aircraft ADD COLUMN maintenance_evidence_ref TEXT NOT NULL DEFAULT '';
ALTER TABLE aircraft ADD COLUMN battery_health_evidence_ref TEXT NOT NULL DEFAULT '';
ALTER TABLE aircraft ADD COLUMN payload_limit_evidence_ref TEXT NOT NULL DEFAULT '';

ALTER TABLE compartments ADD COLUMN sensor_manufacturer TEXT NOT NULL DEFAULT '';
ALTER TABLE compartments ADD COLUMN sensor_serial TEXT NOT NULL DEFAULT '';
ALTER TABLE compartments ADD COLUMN sensor_firmware TEXT NOT NULL DEFAULT '';
ALTER TABLE compartments ADD COLUMN calibration_status TEXT NOT NULL DEFAULT 'NOT_VERIFIED';
ALTER TABLE compartments ADD COLUMN calibration_certificate TEXT NOT NULL DEFAULT '';
ALTER TABLE compartments ADD COLUMN calibrated_at TEXT NOT NULL DEFAULT '';
ALTER TABLE compartments ADD COLUMN calibration_due_at TEXT NOT NULL DEFAULT '';
ALTER TABLE compartments ADD COLUMN last_sequence INTEGER;
ALTER TABLE compartments ADD COLUMN power_status TEXT NOT NULL DEFAULT 'NOT_VERIFIED';
ALTER TABLE compartments ADD COLUMN agitation_status TEXT NOT NULL DEFAULT 'NOT_VERIFIED';

ALTER TABLE compartment_readings ADD COLUMN sensor_sequence INTEGER;
ALTER TABLE compartment_readings ADD COLUMN device_timestamp TEXT NOT NULL DEFAULT '';
ALTER TABLE compartment_readings ADD COLUMN server_received_at TEXT NOT NULL DEFAULT '';
ALTER TABLE compartment_readings ADD COLUMN quality_flag TEXT NOT NULL DEFAULT 'UNVERIFIED';

CREATE TABLE IF NOT EXISTS custody_events (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL,
  mission_id TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL,
  actor_id TEXT NOT NULL DEFAULT '',
  actor_name TEXT NOT NULL DEFAULT '',
  facility_id TEXT NOT NULL DEFAULT '',
  seal_id TEXT NOT NULL DEFAULT '',
  evidence_json TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS hardware_devices (
  id TEXT PRIMARY KEY,
  device_type TEXT NOT NULL,
  manufacturer TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  serial_number TEXT NOT NULL UNIQUE,
  firmware TEXT NOT NULL DEFAULT '',
  owner_ref TEXT NOT NULL DEFAULT '',
  adapter_name TEXT NOT NULL DEFAULT '',
  connection_status TEXT NOT NULL DEFAULT 'NOT_CONNECTED',
  data_source TEXT NOT NULL DEFAULT 'SIMULATED',
  last_seen_at TEXT NOT NULL DEFAULT '',
  last_sequence INTEGER,
  fault_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sensor_calibrations (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  certificate_ref TEXT NOT NULL DEFAULT '',
  calibrated_at TEXT NOT NULL,
  due_at TEXT NOT NULL,
  result TEXT NOT NULL DEFAULT 'NOT_VERIFIED',
  performed_by TEXT NOT NULL DEFAULT '',
  evidence_ref TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS temperature_excursions (
  id TEXT PRIMARY KEY,
  compartment_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL DEFAULT '',
  min_temp_c REAL,
  max_temp_c REAL,
  cumulative_minutes REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'OPEN',
  acknowledged_by TEXT NOT NULL DEFAULT '',
  acknowledged_at TEXT NOT NULL DEFAULT '',
  disposition TEXT NOT NULL DEFAULT 'PENDING_CLINICAL_REVIEW',
  reviewed_by TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT NOT NULL DEFAULT '',
  evidence_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS readiness_assessments (
  id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL,
  assessed_at TEXT NOT NULL,
  assessed_by TEXT NOT NULL DEFAULT '',
  overall_status TEXT NOT NULL,
  checks_json TEXT NOT NULL,
  data_basis TEXT NOT NULL DEFAULT 'SOFTWARE_RECORDS_ONLY',
  explicitly_not_authorisation INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS ix_custody_unit_time ON custody_events(unit_id, occurred_at);
CREATE INDEX IF NOT EXISTS ix_device_owner ON hardware_devices(owner_ref);
CREATE INDEX IF NOT EXISTS ix_calibration_device_due ON sensor_calibrations(device_id, due_at);
CREATE INDEX IF NOT EXISTS ix_excursion_compartment_time ON temperature_excursions(compartment_id, started_at);
CREATE INDEX IF NOT EXISTS ix_readiness_mission_time ON readiness_assessments(mission_id, assessed_at);
