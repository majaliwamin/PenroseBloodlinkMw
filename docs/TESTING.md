# Testing and verification evidence

Results are stated only where the check was actually observed. The repository CI workflow runs backend tests on SQLite and PostgreSQL, frontend tests and a production build; independent dependency vulnerability audits run on pushes and pull requests, and CodeQL runs on pushes to main, pull requests targeting main and a weekly schedule.

## Independent dependency vulnerability audits

CI uses two independent jobs instead of the GitHub Dependency Review action, which requires a repository-level Dependency Graph setting. Both use read-only repository permissions and fail the build on known vulnerabilities or audit errors:

- Python: install `pip-audit==2.10.1` in the CI environment and run `python -m pip_audit --strict -r requirements-dev.txt` in `backend/`. The development manifest references the runtime manifest; the audit resolves their transitive dependencies against public Python package advisories. Python requirements are not a lockfile, so results cover the versions resolved at audit time.
- JavaScript: use Node.js 24, run `npm ci --ignore-scripts` in `frontend/`, and run `npm audit --audit-level=low --include=dev --include=optional`. This audits the committed npm lockfile, including development and optional packages reported by the registry. Low and higher severity findings fail the job.

Neither scan bypasses or ignores advisory findings. Both depend on current advisory data from their upstream services; a clean result is not a guarantee that dependencies are free of undisclosed vulnerabilities, nor is it clinical or aviation certification.

## Automated checks

| Check | Command | Result (21 Dec 2026, local Windows) |
| --- | --- | --- |
| Backend targeted regression tests | `cd backend && .venv/Scripts/python.exe -m pytest -q tests/test_backup.py tests/test_public_demo.py` | **7 passed** (backup file lock and public DEMO path/isolation fixes) |
| Frontend world unit tests | `cd frontend && npx vitest run src/world/world.test.ts` | **14 passed** (geo, terrain, weather, aviation lights) |
| Frontend flight tests | `cd frontend && npx vitest run src/garage/flight.test.ts` | **12 passed** (includes unlimited distance, unlimited endurance and gust tests) |
| Frontend 3D light tests | `cd frontend && npx vitest run src/garage/drone3d.test.ts` | **12 passed** (arm, motor, beacon, strobe and under-motor light placement and controls) |
| Frontend full unit run | `cd frontend && npx vitest run` | **183 passed, 2 failed** in 32 files; both failures are timeouts in the pre-existing heavy geometry tests `src/garage/detail.test.ts` (30 s and 60 s limits) under local load. All other files passed. |
| Frontend production build (CI Linux) | `cd frontend && npm run build` | Configured in CI. Local Windows fails because tracked files whose names differ only by case (`PropulsionStudy.tsx`/`propulsionStudy.ts`, `AcademyWorkshop.tsx`/`academyWorkshop.ts`, `PhysicalController.tsx`/`physicalController.ts`, and others) collide on a case-insensitive file system. A temporary Vite build that forced exact-case resolution succeeded in 28.4 s; that build was served for the browser checks below. |
| Backend full test suite | CI runs SQLite and PostgreSQL jobs | Not re-run in full locally after the latest changes; targeted regression tests passed and CI must be observed. |
| Live smoke test | `python scripts/smoke.py <base_url>` | Existing script. Not run against Render in this change. |

## Unlimited flight world and browser check (21 Dec 2026)

The temporary exact-case build was served by FastAPI with `AUTH_MODE=development` at `http://127.0.0.1:8010` and opened in the Local browser at 1366×768.

- Virtual Flight loaded with no console errors. The world stats bar reported Blantyre, 37 loaded chunks, 0 pending chunks, 720 trees, 39 buildings and a last chunk build of 15.1 ms.
- The lighting panel showed the lighting mode selector, forward/rear white, left red, right green, beacon, strobe, under-motor toggles and day/night scene buttons.
- Arm and START MOTORS completed the startup sequence; Take off reached 3.0 m AGL. Synthetic key hold input flew forward and climbed to 38.4 m AGL; the position changed to 15.7859°S, 35.0059°E, terrain height updated to −5.5 m and later −1.0 m, and the world bar updated.
- Selecting Mount Mulanje rebuilt the world (15.9509°S, 35.6201°E, terrain 14.2 m, 552 trees, 37 buildings, 37 chunks). Storm weather changed wind to 9.0 m/s with 4.5 m/s gusts. Night scene and time 01:00 rendered a dark world with the aircraft still visible. Bright midday restored clear weather, 13:00 and day lighting.
- A local screenshot was captured during this check; `screenshots/` is gitignored, so it is not committed.
- Not verified visually: individual lamp colours on every motor at close range, mobile/phone pairing interaction, and frame rate on low-end devices. These remain code/test and user-device checks.

Earlier full-suite counts in older revisions of this document were stale (for example "4 frontend tests"); the repository now has 32 frontend test files (187 tests including the two new flight tests added after the full local run) and 63 backend test functions. CI remains the source of truth for the complete cross-platform run.

### What `backend/tests/test_api.py` covers

- Reference dashboard values: KPIs 24 (+2), 1 of 2 drones, 3 (+1), 6 all connected; inventory table 14/8/12/6; recent missions order and labels; active mission PB-105 / PB001 / ETA 12 / 8.6 km; cold chain 4.1 °C and 22.8 °C; 4 alerts with 2 unread.
- Inventory listing, registration role restriction, unit detail traceability, status change and audit.
- Database-backed login throttling, logout token revocation, audit hash-chain tamper detection and readiness checks.
- Consistent SQLite backup creation, private backup file permissions, optional retention pruning, and active mission uniqueness.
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

- PostgreSQL 16.11 had been tested before the latest migration and hardening changes. The current migration/test combination is configured in CI; its result must be observed there before claiming current PostgreSQL validation.
- No real hardware adapters exist; sensor/telemetry behaviour was tested only through the DEMO adapters and DEMO simulation endpoints.
- UI interaction checks were limited to route rendering, layout measurements, the mobile drawer toggle and the login form. Button-level workflows (inventory register, request review, mission manifest, cold-chain simulation) were verified through the API tests and the live smoke script, not by clicking every button in the browser.
- On this machine the browser tab is often hidden behind the Desktop window. Hidden tabs pause CSS transitions and timers, so screenshots were taken with the preview full-page option and animations (for example the drawer slide) were verified by class and computed style, not by sight.
- The avatar in the top bar uses initials ("DM") because no photo asset was supplied with the reference image.
- The map is an illustrative DEMO terrain image with a route curve; it is not real satellite imagery and not geographic mapping.
- Time labels ("x min ago", "Completed Today") are relative to the demo clock; on server start seeded event times are moved forward so they stay valid. Within a long-running session the minute counts continue to increase.
