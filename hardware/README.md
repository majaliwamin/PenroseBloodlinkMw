# Hardware Adapters

Interface-first adapters so vendors/devices can be swapped without rewriting the core app.

## Interfaces
- `adapters/gps_adapter.py` — position/telemetry provider (read-only/supervisory)
- `adapters/temperature_sensor_adapter.py` — compartment temperature sensor
- `adapters/battery_monitor_adapter.py` — battery telemetry
- `adapters/lock_adapter.py` — payload door/lock/tamper state

## Rules
- Supervisory only: adapters may read telemetry and report status.
- No adapter may bypass flight-controller safety mechanisms or issue unauthorized flight commands.
- Real hardware commands remain disabled until approvals/validation are complete.
- All demo adapters return clearly marked `is_demo=True` data.
