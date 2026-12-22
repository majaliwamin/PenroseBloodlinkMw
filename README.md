# Penrose BloodlinkMw — Intelligent Medical Aerial Logistics

Control-centre web application for coordinating **mock** drone blood deliveries between a blood bank and hospitals. Every record in this repository is **DEMO data**. No real aircraft, real blood, real temperature sensor or real hospital partnership is represented.

> **Safety position.** Real flight commands and real blood transport are disabled in code (`FLIGHT_OPS_ENABLED=False`, `REAL_BLOOD_TRANSPORT_ENABLED=False`). The application is supervisory only. The AI module is advisory only: it never releases blood, decides compatibility or overrides aviation safety. This application is **not IAT/validation approved for clinical or operational use**.

## Stack

| Layer | Choice |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 6, React Router 7 (no UI library; hand-made SVG icons, logo, line charts and map) |
| Backend | Python 3.14, FastAPI, SQLAlchemy 2, Uvicorn |
| Database | SQLAlchemy ORM over SQLite file for the local demo. PostgreSQL is the production target: set `DATABASE_URL=postgresql+psycopg://user:pass@host/db` and install `psycopg[binary]` (see `requirements.txt`). SQL in `backend/migrations/` uses only portable types (`TEXT`/`INTEGER`/`REAL`, ISO-8601 UTC timestamps, application-generated text IDs). |
| Auth | Stdlib PBKDF2 password hash + HMAC-signed local demo tokens; optional generic OIDC authorization-code sign-in with pre-linked identities. DEMO password: `demo1234` (local mode only). |

The demo runs on SQLite by default. CI runs the migrations and backend tests on SQLite and PostgreSQL, frontend tests and a production build, independent Python and JavaScript dependency vulnerability audits on pushes and pull requests, and scheduled CodeQL analysis. Dependabot checks Python, npm and GitHub Actions dependencies weekly. See `docs/TESTING.md`.

## Quick start (Windows, Git Bash)

Use Node.js 24 for the frontend build and tests, matching CI.

```bash
cd penrose-bloodlinkmw

# 1. Backend environment
cd backend
python -m venv .venv
./.venv/Scripts/python.exe -m pip install -r requirements-dev.txt

# 2. Set a unique signing secret and run the API (serves the built frontend too)
export BLOODLINK_SECRET="replace-with-a-unique-random-value-of-at-least-32-characters"
./.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open `http://127.0.0.1:8000/` and sign in with a DEMO account (for example `dr.majaliwa` / `demo1234`) when using the default `AUTH_MODE=local`. For a password-free writable development workspace, use `AUTH_MODE=development` as described below. If port 8000 is busy, use another port, for example `--port 8010`. For frontend-only development the Vite proxy targets `127.0.0.1:8000` (`frontend/vite.config.ts`).

```bash
# Frontend build (only when you change frontend code)
cd frontend
npm install
npm run build      # outputs frontend/dist, which FastAPI serves
npm run dev        # optional dev server on http://127.0.0.1:5173 (proxies /api to :8000)
```

On start the backend applies pending migrations, seeds DEMO data when the database is empty, and moves existing demo event times forward ("re-anchor") so relative labels such as "10 min ago", "Completed Today" and expiry countdowns stay correct. `POST /api/admin/demo-reset` (admin) rebuilds the DEMO dataset; reset is disabled while OIDC sign-in is enabled so account links are not lost.

## Password-free development workspace (optional)

Set `AUTH_MODE=development` before starting the backend (for Git Bash: `export AUTH_MODE=development`). The application opens directly on Dashboard; the login route redirects to Dashboard, and every module is accessible without signing in. A synthetic administrator identity permits development workflows and writes across the demo modules.

Development mode always uses a newly seeded, isolated temporary SQLite database and ignores `DATABASE_URL`, including PostgreSQL URLs. Its data is disposable and is lost when the process restarts. It never uses production records. Real flight commands and real blood transport remain disabled. Use this mode only on a dedicated development instance: anyone who can reach it can modify its synthetic demo data. Set `AUTH_MODE=local` to restore normal authentication.

## Public DEMO preview (optional)

For a password-free preview, set `AUTH_MODE=public_demo` and start the app.
This mode opens the dashboard without a login, grants only auditor-level viewing
of the synthetic dataset, rejects modifying HTTP requests and disallows password
and OIDC sign-in. CSV exports remain available without modifying audit records.
It always creates a fresh isolated temporary SQLite database, ignoring any
configured database URL. Do not enter real patient or operational data.

The Docker entrypoint selects the direct app startup in these explicit modes,
including when a platform still has a legacy private-preview Docker command.
All other authentication modes retain their normal configured startup command.
To restore authentication, set `AUTH_MODE=local` (or configure `oidc`) and
use an appropriate protected deployment command. No login or role functionality
has been deleted. Real-world safety gates remain disabled in all modes.

## DEMO accounts

| Username | Name | Role | Notes |
| --- | --- | --- | --- |
| `dr.majaliwa` | Dr. Majaliwa | Control Director | Approves missions, acknowledges AI insights |
| `dispatch` | Grace Phiri | Dispatcher | Reviews requests, assigns aircraft, creates missions |
| `lab.officer` | Dr. Thoko Banda | Blood Bank Officer | Registers units, sets status, edits manifests, sets cold-chain thresholds |
| `aviation` | Kondwani Mbewe | Aviation Operator | Aircraft registry, maintenance log, demo flight simulation |
| `qech.clinician` | Dr. Ruth Kachala | Hospital Clinician (QECH) | Creates requests for own hospital only |
| `auditor` | Sam Nkhoma | Auditor | Read-only audit, reports, AI insights |
| `admin` | System Administrator | Administrator | Users, roles, settings, demo reset |

Password for all DEMO accounts: `demo1234`.

## Clinical and hardware evidence APIs

The implementation status, software endpoints and outstanding physical-validation requirements are documented in [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md). The evidence API records blood-unit custody, device metadata and non-authorising mission readiness assessments. Blood-bank release is recorded separately from patient compatibility and bedside transfusion authorisation. Real hardware onboarding and flight commands remain blocked until their authentication, commissioning and independent validation requirements are met.

## Modules

1. **Dashboard** — reference layout: 4 KPI cards, Live Tracking map, Cold-Chain Status, Blood Inventory table, Recent Missions, Alerts & Notifications.
2. **Blood Inventory** — units, statuses, traceability events, register/status changes (blood bank officer or admin only).
3. **Delivery Requests** — request list, create, review, cancel; hospital clinicians see and create only for their hospital.
4. **Missions** — request-linked missions; manifest (two compartments), approve, dispatch, launch (blocked 423), DEMO simulation, cancel, advisory.
5. **Live Tracking** — active flight, route, drone position, telemetry, compartment summary (illustrative map).
6. **Cold-Chain Monitor** — two independent carrier compartments per aircraft (C1 RBC, C2 Platelets), readings, history charts, thresholds, sensor disconnect handling, DEMO simulation of faults.
7. **Hospitals** — registry, cold-storage capability, connectivity, edit (admin/control director/dispatcher).
8. **Aircraft** — DEMO fleet, carrier compartments, hardware adapter registry (all adapters report disconnected / not certified), maintenance log, command endpoint (blocked 423).
9. **AI Intelligence** — advisory insights (demand forecast, shortage, expiry, delivery, cold chain, maintenance, ops summary), acknowledgement, capabilities and limits.
10. **Reports** — summary counts, activity chart and CSV exports (inventory, missions, alerts, audit).
11. **Administration** — users, roles, audit log, settings, open clinical/aviation/engineering questions, DEMO reset.
12. **Virtual Flight** — shared 3D aircraft model and flight simulator with a streaming geospatial world, weather and daylight controls, and aviation lighting controls in the viewport. See [docs/FLIGHT_WORLD.md](docs/FLIGHT_WORLD.md).

See `docs/` for architecture, API, data model, hardware adapters, safety rules, clinical open questions and testing evidence.

## Tests

```bash
cd backend && ./.venv/Scripts/python.exe -m pytest        # API + workflow tests
cd frontend && npx vitest run                             # frontend unit tests
cd frontend && npm run build                              # tsc -b + vite build
```

## Deployment configuration

Copy `.env.example` to `.env`, set `BLOODLINK_SECRET` to a strong random value, and use an explicit PostgreSQL `DATABASE_URL` outside local demos. Check `/api/health` for service state and `/api/ready` for database readiness.

The included `Dockerfile` builds the React frontend and serves it from FastAPI. A local container can be started with `docker compose up --build`.

> Deployment does not enable real flight or real blood transport. Those controls remain hard-disabled in code and require a separately validated clinical/aviation system.

See [docs/OPERATIONS.md](docs/OPERATIONS.md) for scheduled backups, audit integrity, health checks and deployment security boundaries.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).

## Repository layout

```
penrose-bloodlinkmw/
  backend/
    app/            FastAPI app, models, seed, routers, services, ai, adapters
    migrations/     portable SQL migrations (001_initial through 008_correct_aircraft_branding)
    tests/          pytest API tests
  frontend/
    src/            React app (pages, components, lib, garage, world)
    public/         logo, favicon, map-terrain.svg
  docs/             architecture, API, adapters, safety, data model, clinical questions, testing
  scripts/          smoke test and screenshot helpers
```
