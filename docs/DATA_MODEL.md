# Data model

ORM: `backend/app/models.py` (22 ORM tables; `garage_revisions` and `mobile_pairing_sessions` are managed directly by their routers). Portable SQL migrations: `backend/migrations/001_initial.sql` through `008_correct_aircraft_branding.sql` (including `002_ai_acknowledgements.sql` and `002_mobile_pairing_sessions.sql`). The schema contains 24 tables. IDs are application-generated text (`usr_`, `unit_`, `dreq_`, `ms_`, `alr_`, ...). Timestamps are ISO-8601 UTC text (`2026-12-01T10:24:00Z`). Booleans are stored as 0/1 integers.

## Tables

| Table | Purpose | Key fields |
| --- | --- | --- |
| `users` | DEMO staff accounts | username, display_name, title, role, hospital_id, password_hash, active, initials |
| `hospitals` | DEMO hospital registry | code, name, district, level, contact, lat/lng, map_x/map_y (illustrative map only), has_cold_storage, cold_storage_note, services, connected |
| `blood_units` | Traceable blood units | ref, product (`PRBC`, `PLATELETS`, `PLASMA`, `WHOLE_BLOOD`), blood_group, status, location_type (`BANK`, `AIRCRAFT`, `HOSPITAL`), location_id, location_name, compartment_id, collected_at, expires_at, created_at |
| `unit_events` | Unit traceability chain | unit_id, at, action, actor, location, note |
| `delivery_requests` | Hospital requests | ref, hospital_id, requested_by, product, quantity, urgency, required_by, status, note, reviewed_by, reviewed_at, review_note, created_at |
| `missions` | Flight missions | ref, request_id, origin_id, destination_id, aircraft_id, status, priority, progress, distance_km, eta_min, created_by, created_at, dispatched_at, launched_at, completed_at, cancel_reason |
| `mission_units` | Manifest lines | mission_id, unit_id, compartment (`C1`/`C2`), product |
| `mission_events` | Mission timeline | mission_id, at, kind, title, detail, actor |
| `aircraft` | DEMO aircraft | code, name, model, status, battery_pct, range_km, payload_kg, cruise_speed_kmh, approvals (pending/rejected), maintenance dates, demo flag |
| `maintenance_logs` | Aircraft maintenance | aircraft_id, at, kind, note, actor |
| `compartments` | Carrier compartments | aircraft_id, code (`C1`, `C2`), label, product, min_temp_c, max_temp_c, current_temp_c, sensor_id, sensor_connected, agitation, last_reading_at |
| `compartment_readings` | Sensor history | compartment_id, at, temperature_c, sensor_connected, source |
| `alerts` | Notifications | at, severity, category, title, message, source_ref, read, acknowledged_by, acknowledged_at |
| `audit_log` | Audit trail with hash chain | at, actor, actor_role, action, entity, entity_id, detail, prev_hash, entry_hash |
| `audit_chain_state` | Audit chain anchor | singleton state for the signed hash chain |
| `login_attempts` | Database-backed login throttling | username, attempted_at, success |
| `settings` | Runtime flags (read-only facts) | key, value, description |
| `schema_migrations` | Applied SQL files | name, applied_at |
| `ai_acknowledgements` | Human acknowledgement of advisory insights | insight_key, at, actor, note |
| `mobile_pairing_sessions` | Durable phone pairing and flight relay | pair_id, purpose, device hash/label, expiry, latest telemetry/control JSON |
| `garage_revisions` | Saved Garage project revisions | project, revision, payload JSON, timestamps |
| `custody_events` | Blood-unit custody evidence | unit_ref, event type, actor, at, metadata |
| `hardware_devices` | Simulated hardware-device registry | device identifiers, commissioning fields, metadata |
| `sensor_calibrations` | Sensor identity and calibration metadata | compartment/sensor, calibration fields |
| `temperature_excursions` | Temperature excursion evidence and review | compartment, readings, review disposition |
| `readiness_assessments` | Non-authorising mission readiness | mission_ref, checks, verdict, metadata |

## KPI definitions (dashboard)

Seed data is internally consistent with the reference dashboard:

- **Blood Inventory: 24 Units, +2 since yesterday** — units with status `AVAILABLE` stored at the central blood bank (`BANK-BT`) = 24. Two of them were registered in the last 24 h (`+2`).
- **Inventory table 14 / 8 / 12 / 6** — network-wide `AVAILABLE` units by product: PRBC 14, Platelets 8, Plasma 12, Whole Blood 6 (40 total). Units `IN_TRANSIT` on the active mission (3 PRBC units on PB-105) are not counted as available.
- **Active Missions: 1 of 2 drones** — one mission `IN_FLIGHT` (PB-105, aircraft PB001); the fleet has two DEMO aircraft.
- **Completed Today: 3, +1 vs yesterday** — calendar-day (local date) count of completed missions: PB-100, PB-103, PB-104 today; PB-101 and PB-102 yesterday.
- **Partner Hospitals: 6, All connected** — six DEMO hospital records, each `connected = 1`.

## Reference seed values

- Active mission **PB-105**: Blood Bank (Blantyre) → Queen Elizabeth Central Hospital, aircraft **PB001** (battery 78%, `IN_FLIGHT`), progress 0.42, ETA 12 min, 8.6 km, 3 PRBC units in transit, manifest in C1 (RBC).
- **PB002** is `CHARGING` at 20% battery (below the assumed 30% dispatch reserve); this raises the "Battery at 20% – Drone PB002" alert.
- Recent missions: PB-104 (Blood Bank → QECH, completed ~12 min before seed), PB-103 (MUST → Chiradzulu, earlier today), PB-102 (Blood Bank → Mzuzu, yesterday), PB-101 (MUST → Ndirande, yesterday).
- Alerts (4, two unread): battery 20% PB002 (10 min), PB-104 completed (12 min), temperature normal PB001 (14 min), new request from QECH DR-2051 (18 min).
- Compartments: PB001-C1 RBC 4.1 °C range 2–10 °C; PB001-C2 Platelets 22.8 °C range 20–24 °C; PB002-C1 5.1 °C; PB002-C2 21.6 °C. Readings every 15 minutes, 7 points per compartment.
- Requests DR-2044..DR-2051; DR-2051 (QECH, 4 PRBC, routine, `REQUESTED`) is the new-request alert source.
- Non-available units exist for realism: 1 expired, 1 quarantine, 1 discarded (shown in inventory status filters, not in the KPI).

## Demo clock

`settings.demo_anchor_at` stores the seed moment. On server start, `reanchor_demo()` (DEMO mode only) shifts all `at` / `*_at` timestamp columns by the elapsed time so that relative labels and expiry countdowns remain as designed. `POST /api/admin/demo-reset` wipes and re-seeds the dataset.

Users may have a nullable `(oidc_issuer, oidc_subject)` pair, uniquely indexed when both values are present. The pair is linked by an administrator; sign-in never provisions an account or matches by email.
