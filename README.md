# Penrose BloodlinkMw

**Intelligent Medical Aerial Logistics** — a modular, upgradeable control platform for blood inventory, drone delivery missions, cold-chain monitoring, and operational intelligence.

> **Status:** Functional software foundation / demo. All operational data shown by default is **DEMO** data and must never be represented as real aircraft telemetry, real blood inventory, or real hospital partnerships.

## Reference
- Visual ground truth: `reference-dashboard.png` (attached dashboard reference)
- Product: Penrose BloodlinkMw (independent project; not part of Penrose ScholarMW, Diagnostix, or MNH Smart Calendar)

## Stack
- **Frontend:** React + TypeScript (Vite)
- **Backend:** Python + FastAPI
- **Database:** PostgreSQL (production target) via SQLAlchemy; SQLite default for local demo/dev (`DATABASE_URL` override supported)
- **Auth:** JWT + role-based permissions (RBAC)

## Modules (all routed, independently structured)
1. Dashboard
2. Blood Inventory
3. Delivery Requests
4. Missions
5. Live Tracking
6. Cold-Chain Monitor
7. Hospitals
8. Aircraft
9. AI Intelligence (advisory only)
10. Reports
11. Administration

## Medical carrier (initial physical model, reflected in software)
Enclosed carrier with **two independent compartments**:
- **Compartment 1:** Packed Red Blood Cells (PRBC)
- **Compartment 2:** Platelets

Independent temperature monitoring, sensor IDs, status, history, alerts, and payload traceability per compartment. **Clinical transport profiles (temperature ranges, hold times, handling) must be approved by transfusion medicine experts before real use.**

## Safety & compliance boundaries
- AI is **advisory only**. It must never independently authorise blood release, determine compatibility, or override aviation safety controls.
- Aircraft integration is **supervisory only**. No bypass of flight-controller safety mechanisms; no unauthorised flight commands.
- **Real flights and real blood transport remain disabled** until relevant aviation, clinical, engineering, and institutional approvals/validations are obtained.
- Demo/simulated data is clearly labelled `DEMO`.

## Quick start (local demo)

### Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
API: http://localhost:8000 (docs at `/docs`)

### Frontend
```bash
cd frontend
npm install
npm run dev
```
App: http://localhost:5173

### Default demo login
- Username: `dr.majaliwa` / Password: `demo1234` (Hospital Operations role)
- Admin: `admin` / Password: `admin1234`

## Configuration
- `DATABASE_URL` — SQLAlchemy URL (default `sqlite:///./bloodlink_demo.db`; set to PostgreSQL for production)
- `SECRET_KEY` — JWT signing key (change in production)
- `BLOODLINK_DEMO_MODE=true` — keeps demo labeling and disables real-dispatch/hardware command paths

## Repository layout
```
backend/    FastAPI app, models, schemas, routers, services, seed data, tests
frontend/   React+TS app, modules, components, styles
docs/       architecture, clinical/aviation review notes, API notes
hardware/   hardware adapter interfaces (GPS, temp sensors, battery, locks)
```

## Items requiring expert review (not invented)
See `docs/EXPERT_REVIEW_REQUIRED.md`.