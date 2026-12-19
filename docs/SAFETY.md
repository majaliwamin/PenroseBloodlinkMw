# Safety rules and limits

Penrose BloodlinkMw is a **supervisory** control-centre prototype with **DEMO data only**. It does not control aircraft, release blood or make clinical decisions.

## Hard-coded limits

These values are Python constants in `backend/app/config.py`. No API endpoint can change them.

| Constant | Value | Effect |
| --- | --- | --- |
| `FLIGHT_OPS_ENABLED` | `False` | `POST /api/missions/{ref}/launch` and `POST /api/aircraft/{ref}/command` always return HTTP **423** with `{code: "REAL_FLIGHT_OPS_DISABLED"}`. |
| `REAL_BLOOD_TRANSPORT_ENABLED` | `False` | Real transport workflows cannot start. |
| `DEMO_MODE` | `True` | All data is labelled DEMO. |

## Command gate

All flight-command calls go through `SupervisoryCommandGate` (`backend/app/safety.py`). It always raises `FlightCommandBlockedError`. There is no bypass and no flight-controller integration. The application never overrides flight-controller safety behaviour.

The only actions that change flight state are clearly named **DEMO simulation** endpoints:

- `POST /api/missions/{ref}/simulate` with `{step: "launch" | "in_flight" | "delivered"}`
- `POST /api/demo/simulate/coldchain` (normal / high / low / disconnect / reconnect)
- `POST /api/demo/simulate/battery`

Each of these writes an audit record with `DEMO_` prefixed action names.

## AI limits

- `GET /api/ai/insights` returns `advisory_only: true`, `data_basis: "DEMO data"`, a disclaimer, capabilities and limits.
- The AI module has **no write path** to inventory, requests, missions, aircraft or cold-chain records. The only POST under `/api/ai` is `/acknowledge`, which records that a human has read an insight.
- AI outputs never authorise blood release, determine compatibility or override aviation safety.
- Forecasting uses transparent rules over DEMO history (no trained clinical model is claimed).

## Blood release and clinical decisions

- Blood unit status changes require the `blood_bank_officer` or `admin` role and are recorded in the unit traceability history and audit log.
- Compatibility and patient matching are outside the system.
- Cold-chain excursions raise alerts. Quarantine is a manual, role-gated action.

## Hardware

All hardware adapters (`SENSOR`, `FLIGHT_TELEMETRY`, `PAYLOAD_LOCK`) are placeholders. They report `connection_state: "DISCONNECTED"` and no certified device. See `docs/HARDWARE_ADAPTERS.md`.

## Data honesty

- Demo aircraft are labelled "DEMO" in the seed data; all six hospitals are DEMO records.
- The UI shows a "DEMO DATA" chip, a dashboard footer note and explicit DEMO banners on modules that simulate state.
- Default seeded credentials are for the DEMO only.
