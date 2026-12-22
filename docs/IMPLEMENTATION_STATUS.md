# Penrose BloodlinkMw — implementation and validation status

This document separates software features from physical, clinical and aviation validation. A database flag, simulated reading or passing automated test is not proof that a physical system is safe.

## Implemented in the software foundation

- QR phone-to-dashboard pairing for the Mobile Field Simulator and Virtual Flight. The authenticated desktop creates a single-use pairing QR (3-minute expiry); the phone exchanges it for a scoped telemetry token (8-hour expiry), sends validated GPS/orientation/motion samples, and the dashboard polls the latest measurements. The phone token is stored only as a hash server-side, pairing can be revoked, and the one-time code is placed in the URL fragment. Pairing sessions are stored in the database table `mobile_pairing_sessions` (migration `002_mobile_pairing_sessions.sql`), so sessions survive a process restart. Heartbeat traffic extends the device expiry. This remains a demonstration relay, not a safety-certified command link.

- Mobile Field Simulator: browser-based phone GPS location, GPS altitude (when provided), horizontal/vertical accuracy, ground speed, device orientation and motion readings where supported. Supports timestamped route capture and CSV export. Experimental barometer access is detected where available; no pressure-to-altitude conversion is asserted without a reference pressure. Measurements remain device-derived estimates and do not authorise flight or replace certified navigation equipment.

- Explicit isolated development mode and inventory-detail hospital scoping (see PR #25).
- Additive migration 007 for blood donation/component provenance, screening and QC status, blood-bank release records, aircraft evidence references, sensor identity/calibration metadata, sensor sequence/timestamps, custody events, hardware-device registry, temperature excursion records and mission readiness assessments.
- Blood-bank quality metadata endpoint: `PATCH /api/inventory/{unit_ref}/quality`.
- Controlled blood-bank release endpoint: `POST /api/inventory/{unit_ref}/release`. It requires screening PASS and QC PASS or NOT_APPLICABLE, an AVAILABLE unit and a future expiry. Compatibility testing and bedside transfusion authorisation remain separate.
- Mission manifest assignment now requires a recorded blood-bank release.
- Synthetic seeded units are explicitly labelled as released demo fixtures; newly registered units are NOT_RELEASED until the workflow is completed.
- Custody evidence endpoints: `POST /api/evidence/custody` and `GET /api/evidence/custody/{unit_ref}`.
- Simulated hardware-device registry: `POST /api/evidence/devices` and `GET /api/evidence/devices`. Hardware registration is deliberately blocked until authenticated device credentials and commissioning evidence exist.
- Mission readiness evidence endpoints: `POST /api/evidence/missions/{mission_ref}/readiness` and `GET /api/evidence/missions/{mission_ref}/readiness`.
- Temperature excursion evidence endpoints: `POST /api/evidence/compartments/{compartment_id}/excursions`, `GET /api/evidence/compartments/{compartment_id}/excursions` and `PATCH /api/evidence/excursions/{excursion_id}/review`. Reviews are human-recorded dispositions and do not automatically release or discard any unit.
- Readiness checks distinguish PASS, FAIL and NOT_VERIFIED. The report is explicitly non-authorising and cannot approve dispatch or flight.
- Read-only hardware adapter dataclasses carry device sequence, timestamp, firmware, calibration, battery-health and payload-lock evidence fields.

## Flight world, weather and aviation lighting (simulation)

- Unlimited simulated movement: no horizontal boundary and a configurable altitude ceiling of 5000 m by default. Finite battery endurance is the default; unlimited endurance and simulated battery pack swaps remain an explicit exploration option. Neither mode represents validated aircraft range or endurance.
- Floating-origin streaming world around the aircraft. Deterministic procedural terrain includes hills, mountains, plateaus, valleys, lakes, rivers, ponds, roads, farmland, woodland, settlements and water. Malawi and regional presets are included, with custom latitude/longitude and region type inputs.
- Six weather presets affect sky, fog, clouds, rain and wind. Wind direction drifts and deterministic gusts affect flight drift and attitude. Daylight defaults to bright 13:00 and can be changed with the time-of-day slider.
- Aviation lights are evaluated with deterministic timing and mounted on the arms near each motor, with under-motor lamps, a red beacon and a white double-flash strobe. Left navigation is red, right navigation is green, front and rear position lights are white. Lighting controls remain inside the Virtual Flight viewport.
- Limits: terrain is procedural and is not based on surveyed DEM or satellite data. Buildings, roads and settlements are generated art. There is no terrain or building collision, no airspace and no traffic. Visual browser verification of the new world and controls is still required.
- See `docs/FLIGHT_WORLD.md` for the model, conventions and limits.

## Not physically integrated or validated

The following require real equipment, authenticated device communications, documented engineering limits and witnessed tests:

- Actual drone/autopilot, GPS, battery-management and telemetry links.
- Physical carrier, independent compartment control, insulation, thermal mapping, vibration/shock testing and power endurance.
- Temperature sensor calibration certificates and authenticated sensor readings.
- Platelet agitator operation, speed/continuity monitoring and fault alarms.
- Payload mass, centre of gravity, structural attachment and secure-lock testing.
- Weather, airspace, route-risk and communications/lost-link evidence.
- Clinical approval of product-specific transport profiles, excursion limits, permitted transit duration and disposition.
- Regulatory approval, aircraft registration, airworthiness, operator licensing and flight authorisation.
- Predictive AI training on validated, representative operational datasets.

## Safety boundaries

- Real flight commands remain blocked.
- Real blood transport remains disabled.
- Simulated and demo readings must never be presented as physical measurements.
- A readiness assessment is not an aviation clearance, clinical release, product-compatibility decision or permission to launch.
- Temperature excursions remain subject to transfusion-service review; software must not automatically declare affected components safe.
- Clinical thresholds must be configured only after approval by the responsible transfusion service and relevant standards/regulatory authority.

## API behaviour

All new evidence records are append-oriented and include actor/time references. Evidence JSON is retained as supplied structured metadata; integrations must add signature/authentication, device identity verification, replay protection and schema validation before accepting live hardware data.

The readiness API intentionally returns NOT_VERIFIED for requirements without verifiable source evidence. A missing evidence source is not treated as a successful check.


## Live field map and altitude profile

- The Mobile Field Simulator renders the recorded or paired-phone GPS track over OpenStreetMap tiles and plots available GPS altitude against cumulative distance. Map tiles require an internet connection and are attributed to OpenStreetMap contributors.
- Missing GPS altitude samples are omitted from the profile. Values remain phone-derived estimates and the visualisation is for field observation only; it is not navigation guidance, certified elevation data or an aircraft flight profile.
