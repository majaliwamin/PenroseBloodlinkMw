# Testing and verification evidence

All checks below were run on the build machine (Windows, Git Bash, Python 3.14.7, Node 24). Results are stated only where the check was actually observed.

## Automated checks

| Check | Command | Result |
| --- | --- | --- |
| Backend API tests (pytest, 19 tests) on SQLite | `cd backend && ./.venv/Scripts/python.exe -m pytest` | **19 passed** (1 third-party deprecation warning from FastAPI's TestClient about `httpx`) |
| Backend API tests (pytest, 19 tests) on PostgreSQL 16.11 | `DATABASE_URL=postgresql+psycopg://bloodlinkmw:bloodlinkmw@127.0.0.1:5432/bloodlinkmw_test ./.venv/Scripts/python.exe -m pytest` | **19 passed** (same warning), no SQL changes needed |
| Migrations on PostgreSQL 16.11 | `DATABASE_URL=postgresql+psycopg://bloodlinkmw:bloodlinkmw@127.0.0.1:5432/bloodlinkmw` + `run_migrations(engine)` | `001_initial`, `002_ai_acknowledgements` applied; 16 tables in `public` |
| Live smoke test against the server on PostgreSQL 16.11 | `./backend/.venv/Scripts/python.exe scripts/smoke.py http://127.0.0.1:8011` | **51/51 checks passed** (exit 0); `/api/health` reported `db_target: PostgreSQL (production / staging)` |
| Frontend type check | `cd frontend && npx tsc -b` | exit 0 |
| Frontend unit tests (vitest, 4 tests for format helpers) | `cd frontend && npx vitest run` | **4 passed** |
| Frontend production build | `cd frontend && npm run build` | built `frontend/dist` (tsc -b + vite build) |
| Live smoke test against the running server | `./backend/.venv/Scripts/python.exe scripts/smoke.py http://127.0.0.1:8010` | **51/51 checks passed** (exit 0) |

### What `backend/tests/test_api.py` covers

- Reference dashboard values: KPIs 24 (+2), 1 of 2 drones, 3 (+1), 6 all connected; inventory table 14/8/12/6; recent missions order and labels; active mission PB-105 / PB001 / ETA 12 / 8.6 km; cold chain 4.1 °C and 22.8 °C; 4 alerts with 2 unread.
- Inventory listing, registration role restriction, unit detail traceability, status change and audit.
- Delivery request creation (including clinician own-hospital restriction), review, cancel.
- Mission workflow: create from approved request, manifest validation per compartment, approve, dispatch; **launch always 423 `REAL_FLIGHT_OPS_DISABLED`**; DEMO simulation steps; cancel releases units; advisory is read-only.
- Aircraft: list, adapters (all disconnected, uncertified), patch, maintenance log; command endpoint **423**.
- Cold chain: two compartments per aircraft with own sensor IDs; thresholds; DEMO simulation of abnormal temperature and sensor disconnect/reconnect; ingest; alerts raised.
- AI: advisory only flags, capability keys, no write endpoint (405/404), acknowledgement allowed only for permitted roles and never mutates operational data.
- Reports summary and CSV exports.
- Hospitals, alerts (read, read-all, unread count), admin (users, roles, audit, settings, open questions, demo reset).
- Tracking overview with route geometry and drone position.

### What `scripts/smoke.py` covers on the live server

Logs in with real DEMO roles against the running server and checks:

- `/api/health` flags; SPA index and fallback routes; map asset; 401 without a token.
- Dashboard reference values and shapes, recent mission short labels (`Blood Bank → QECH`, `MUST → Chiradzulu`, `Blood Bank → Mzuzu`, `MUST → Ndirande`).
- Every module's main read endpoint returns 200; CSV export.
- AI advisory flags, insight categories present, no write endpoint; launch/command blocked with 423 for the aviation operator; control director gets 403 on launch and admin-user endpoints; clinician sees own hospital requests only and cannot read audit or reports.
- Cold-chain DEMO simulation: abnormal temperature on PB001-C2 (Platelets), sensor disconnect, restore normal.
- Admin DEMO reset returns the dashboard to the clean reference state.

## Browser checks (preview)

Run in the Freebuff Local browser tab at 1600×900 against `http://127.0.0.1:8010` (FastAPI serving `frontend/dist` on port 8010 because another unrelated local app already held port 8000 on this machine).

- Login page rendered; DEMO sign-in succeeded (POST `/api/auth/login` 200 → redirect to `/`).
- Dashboard rendered: 4 KPI cards, map, cold-chain card, inventory table (4 rows), recent missions (4 rows), alerts (4 rows).
- Layout measured at 1600×900: sidebar 222×900, top bar 75 px, KPI row 98 px, middle row 364 px, lower row 280 px, footer ends at 888 px; the main pane does not scroll (`scrollHeight == clientHeight == 900`). No console errors.
- Each of the 11 module routes was opened in the browser and rendered its page title, cards and data rows with no error box: Inventory (59 unit rows), Delivery Requests (8 rows), Missions (6 rows), Live Tracking (3 cards), Cold-Chain Monitor (4 cards), Hospitals, Aircraft, AI Intelligence (3 cards, 15 insight/limit items), Reports (6 cards), Administration (roles/open questions). Navigation was done by SPA route change in the page; data loaded from the live API.
- Screenshot saved to `docs/screenshots/dashboard-1600x900.png` (PNG verified as 1600×900 pixels, full page) and compared with the reference image. After the comparison, these points were corrected: recent mission routes now read `Blood Bank → QECH`, `MUST → Chiradzulu`, `Blood Bank → Mzuzu`, `MUST → Ndirande`; the destination label sits to the right of the marker and wraps; the route curve bows more; marker dots are centred on the route coordinates; KPI/alert times stay relative through the demo clock.
- Responsive checks in the browser:
  - 390×844: no horizontal overflow (`scrollWidth == 390`), hamburger shown, sidebar off-canvas (fixed, translated out), KPI row 2 columns, middle and lower rows 1 column; tapping the hamburger adds the `open` class and shows the scrim.
  - 1024×768: no horizontal overflow (`scrollWidth == 1024`), hamburger shown, KPI row 2 columns, middle and lower rows 1 column.
- Console messages after all browser checks: only two 401 responses (the deliberate session invalidation after DEMO reset); no script errors. Server log had no 5xx responses during UI checks.

## Known limits of this verification

- Real PostgreSQL was not installed on the build machine. To run the PostgreSQL check, a temporary local PostgreSQL 16.11 server (official PostgreSQL binaries, `postgres.exe --version` = "PostgreSQL 16.11") was started on `127.0.0.1:5432` with a scratch data directory under the system temp folder. `psycopg[binary]` 3.3.10 was installed in the backend venv. The role `bloodlinkmw` and databases `bloodlinkmw` and `bloodlinkmw_test` were created. The server, the test databases and the temporary files were removed after the checks. No repository SQL file needed a change for PostgreSQL; only `backend/tests/conftest.py` changed so an external `DATABASE_URL` is used when set (otherwise it uses a throwaway SQLite file).
- No real hardware adapters exist; sensor/telemetry behaviour was tested only through the DEMO adapters and DEMO simulation endpoints.
- UI interaction checks were limited to route rendering, layout measurements, the mobile drawer toggle and the login form. Button-level workflows (inventory register, request review, mission manifest, cold-chain simulation) were verified through the API tests and the live smoke script, not by clicking every button in the browser.
- On this machine the browser tab is often hidden behind the Desktop window. Hidden tabs pause CSS transitions and timers, so screenshots were taken with the preview full-page option and animations (for example the drawer slide) were verified by class and computed style, not by sight.
- The avatar in the top bar uses initials ("DM") because no photo asset was supplied with the reference image.
- The map is an illustrative DEMO terrain image with a route curve; it is not real satellite imagery and not geographic mapping.
- Time labels ("x min ago", "Completed Today") are relative to the demo clock; on server start seeded event times are moved forward so they stay valid. Within a long-running session the minute counts continue to increase.
