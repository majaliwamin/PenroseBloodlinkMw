# Hardware adapters

File: `backend/app/adapters/` (`base.py`, `demo.py`, `registry.py`, `__init__.py`). Exposed read-only at `GET /api/aircraft/adapters`.

## Purpose

The control centre must never talk to real hardware directly from routing or UI code. All device access goes through adapter interfaces so that real drivers can be added later behind the same contract and safety review.

## Interfaces

- `TemperatureSensorAdapter` — `read(compartment_id) -> SensorReading | None`, `status()`. Each carrier compartment (`C1`, `C2`) has its own sensor.
- `FlightTelemetryAdapter` — `snapshot(aircraft_code) -> TelemetryFrame | None`, `status()`.
- `PayloadLockAdapter` — `status()`, `lock/unlock` not implemented for real hardware.

Every adapter exposes `info()` with `kind`, `name`, `connection_state`, `certified`, `note`, and `send_command(...)` which raises `FlightCommandBlockedError` (through `SupervisoryCommandGate`).

## DEMO placeholders

`DemoSensorAdapter`, `DemoTelemetryAdapter` and `DemoPayloadLockAdapter` are registry placeholders:

- `connection_state: "DISCONNECTED"` — no real device exists.
- `certified: false`.
- They do not open sockets or serial ports.
- Temperature readings in the DEMO come from `POST /api/cold-chain/ingest` or `/api/demo/simulate/coldchain`, which write to the database as clearly labelled DEMO sensor frames.
- Flight telemetry in the DEMO comes from `POST /api/missions/{ref}/simulate`.

## Adding real hardware later

1. Implement the interface in a new module; keep all network/serial access inside it.
2. Return `info()` honestly (certified flag only after a validation programme).
3. Register the adapter in `registry.py` behind an explicit disabled-by-default setting.
4. Flight control commands must stay outside this application unless a separate safety case and certified command channel are approved (see `docs/CLINICAL_OPEN_QUESTIONS.md`, AVIA-02).
5. Sensor selection, calibration and data integrity are open (ENG-02).
