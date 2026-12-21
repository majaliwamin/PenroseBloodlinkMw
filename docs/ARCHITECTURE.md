# Architecture

## Overview

```
Browser (React SPA)
   │  fetch /api/*  (Bearer token, JSON)
   ▼
FastAPI app (backend/app/main.py)
   ├── routers/        auth, dashboard, inventory, requests, missions, tracking, cold-chain,
   │                   hospitals, aircraft, ai, reports, admin, alerts, demo, evidence,
   │                   garage, mobile-pairing
   ├── services/       tracking (illustrative route geometry)
   ├── ai/engine.py    rule-based advisory insights (read-only)
   ├── adapters/       hardware adapter interfaces + DEMO placeholders + registry
   ├── safety.py       SupervisoryCommandGate (always blocks real commands)
   ├── security.py     PBKDF2 hashing, HMAC demo tokens, RBAC helpers, audit writer
   ├── models.py       SQLAlchemy ORM (22 tables)
   ├── migrate.py      applies backend/migrations/*.sql in order
   └── seed.py         DEMO dataset, ensure_seed, reanchor_demo
   │
   ▼
SQLAlchemy → SQLite file (local DEMO) or PostgreSQL via DATABASE_URL (production target)
```

When `frontend/dist` exists, FastAPI also serves the built single-page app and falls back to `index.html` for client-side routes. `/assets/*` is mounted as static files; other files in `dist/` (for example `map-terrain.svg`) are returned directly.

## Frontend structure

```
frontend/src/
  main.tsx, App.tsx           router + auth guard
  styles.css, pages.css       design system (no UI framework)
  lib/
    api.ts                    fetch wrapper, ApiError, token storage
    auth.tsx                  AuthProvider, useAuth, hasRole
    useApi.ts                 data loading hook (loading / error / reload)
    format.ts                 date, relative time, status labels and pill tones
  components/
    Layout.tsx                navy sidebar, topbar, alerts bell popover, profile menu, role-filtered nav
    MapView.tsx               illustrative map: terrain image, route curve, markers, zoom, info box
    LineChart.tsx, Logo.tsx, Icons.tsx, ui.tsx (Modal, Toast, Banner, Loading, ErrorState, EmptyState, Pill)
  garage/                     shared 3D aircraft model, Garage renderer, flight physics and controls
  world/
    geo.ts                    WGS84 helpers, location presets and origin rebase threshold
    terrain.ts                deterministic procedural terrain, water, roads, farms and settlements
    weather.ts                weather presets, evolving wind, sun position and sky palette
    aviationLights.ts         light conventions, deterministic beacon/strobe timing and modes
    environment.ts            streaming Three.js chunks, instanced vegetation/buildings, sky, clouds and rain
  pages/
    Login, Dashboard, BloodInventory, DeliveryRequests, Missions, LiveTracking,
    ColdChain, Hospitals, Aircraft, AIIntelligence, Reports, Administration,
    Garage, VirtualFlight
```

## Flight world

Virtual Flight uses the same shared aircraft model, `flight` store and
`Garage3D` viewport as the Garage. The viewport passes an `environment`
setting to the shared renderer. When it is enabled, `WorldEnvironment` streams
terrain chunks around the aircraft, places the aircraft at its local position
relative to a floating origin, and drives sun, sky, fog and exposure from the
weather and time-of-day settings. The studio scene restores its daylight
backdrop and lighting when the world is off. Aviation lights are evaluated
once per frame in the shared renderer and applied to the arm-mounted and
under-motor lamps in the shared 3D model. See [FLIGHT_WORLD.md](FLIGHT_WORLD.md).

Design values reproduce the reference screenshot at 1600×900: 222 px navy sidebar, purple gradient active nav pill, four pastel KPI cards, a dark-headed map card (~61%) beside Cold-Chain Status (~39%), and three lower cards (Blood Inventory, Recent Missions, Alerts & Notifications). Below 1100 px the sidebar becomes an off-canvas drawer, the map and cold-chain cards stack, and KPI cards use two columns; below 760 px they stack further.

## Backend structure

- **Routers** are thin: validation, RBAC checks, calls to models/services, audit writes.
- **RBAC**: `security.py` defines seven roles and `require_roles(...)`. Hospital clinicians are restricted to their own hospital for requests.
- **Audit**: `audit(db, actor, action, entity, entity_id, detail)` writes to `audit_logs`.
- **Migrations**: `migrations/001_initial.sql` through `008_correct_aircraft_branding.sql` (including `002_mobile_pairing_sessions.sql` alongside `002_ai_acknowledgements.sql`). `migrate.py` records applied files in `schema_migrations`; the migrations include session revocation, login throttling, audit integrity, and one-active-mission constraints.
- **Demo clock**: `seed.py` sets `settings.demo_anchor_at`. On startup `reanchor_demo` moves all stored event timestamps forward by the elapsed time so the DEMO remains internally consistent when reopened later.

## Data flows

1. **Request → mission → DEMO flight**: clinician/dispatcher creates a request (`REQUESTED`) → lab officer/dispatcher/control director reviews (`APPROVED`/`REJECTED`) → dispatcher/control director assigns aircraft and creates a mission (`PLANNED`, `DRAFT` manifest) → lab officer records the manifest (units from bank stock, per compartment) → control director approves (`APPROVED`) → aviation operator dispatches (`DISPATCHED`) → launch is blocked (423); the aviation operator can run the DEMO simulation (`IN_FLIGHT`, then `DELIVERED`), which moves units to the destination and expires delivered cold-chain/telemetry demo records accordingly.
2. **Cold chain**: each aircraft has compartments `C1` and `C2`, each with its own sensor, product range, reading history, status and alerts. `POST /api/cold-chain/ingest` accepts sensor frames (demo ingest); disconnect marks readings stale and raises an alert.
3. **Alerts**: created by workflows (low battery, mission completion, sensor faults, new requests). Bell badge shows unread count.

## Why SQLite for the demo and PostgreSQL for production

PostgreSQL is the production database. The local demo defaults to a SQLite file because PostgreSQL was not installed on the build machine. The code uses SQLAlchemy with a `DATABASE_URL` setting. All DDL uses portable column types and ISO-8601 UTC text timestamps. The same migrations, tests and smoke checks were run and passed on PostgreSQL 16.11 (see `docs/TESTING.md`). Switch with `DATABASE_URL=postgresql+psycopg://...` after installing `psycopg[binary]` (it is in `requirements.txt`).
