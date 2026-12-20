# Penrose BloodlinkMw — Architecture

## Goals
- Faithful dashboard reproduction (reference image as visual ground truth).
- Modular, independently upgradeable system for medical aerial logistics.
- Safety-first boundaries: supervisory aircraft integration, advisory AI, demo mode by default.

## Stack
- Frontend: React + TypeScript + Vite (modular pages per domain)
- Backend: FastAPI + SQLAlchemy + Pydantic
- DB: SQLite for local demo; PostgreSQL for production (`DATABASE_URL`)
- Auth: JWT bearer tokens + RBAC (`admin`, `hospital_ops`, `dispatcher`, `clinician`, `aviation_supervisor`, `viewer`)

## Module boundaries (API + UI)
Each domain has its own router/schema/model slice and frontend module page:
- Dashboard: aggregated KPIs (`/api/dashboard/summary`)
- Blood Inventory: units + summary (`/api/inventory/*`)
- Delivery Requests: request workflow (`/api/requests/*`)
- Missions: planning/status tracking (`/api/missions/*`) — no real flight commands
- Live Tracking: supervisory tracking view (`/api/tracking/live`) — demo telemetry
- Cold-Chain Monitor: compartments/readings/simulations (`/api/cold-chain/*`)
- Hospitals: registry (`/api/hospitals/*`)
- Aircraft: fleet + status (`/api/aircraft/*`)
- AI Intelligence: advisory insights (`/api/ai/insights`)
- Reports: summaries + audit (`/api/reports/*`)
- Administration: users/config (`/api/admin/*`)

## Data model (core)
- users, hospitals, blood_units, delivery_requests, aircraft, missions
- cold_chain_compartments (2 per aircraft, independent), temperature_readings
- alerts, audit_logs

## Carrier model (initial)
Two independent enclosed compartments per aircraft:
- Compartment 1: PRBC (sensor + temp + status + history + payload traceability)
- Compartment 2: Platelets (independent sensor/temp/status/history/traceability)
No assumption of identical transport profiles; clinical approval required.

## Hardware integration (adapter pattern)
`hardware/adapters/` defines interfaces for GPS, temperature sensors, battery, lock/tamper.
Adapters are vendor-specific implementations behind stable interfaces; core app depends on interfaces only.

## Safety controls
- `BLOODLINK_DEMO_MODE=true` by default.
- No real dispatch / no real blood transport enabled.
- Aircraft integration supervisory only; no flight-controller bypass or unauthorized commands.
- AI advisory only; no autonomous blood release/compatibility/safety override.
- Audit log records security/operations actions.

## Testing
- Backend: pytest API smoke/integration tests (auth, RBAC, CRUD, workflows, cold-chain simulation).
- Frontend: TypeScript build; manual/module smoke via running app.

## Future upgrades
- Real PostgreSQL + Alembic migrations
- WebSocket telemetry stream
- Vendor adapters (drone/GPS/sensor/lock)
- Map provider integration (approved tiles)
- SSO/MFA, hardened secrets, observability