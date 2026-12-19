"""Adapter registry. The aircraft.adapter column selects the aircraft adapter by key."""
from ..config import FLIGHT_OPS_ENABLED
from .base import SupervisoryCommandGate
from .demo import (
    DemoAircraftAdapter, DemoBatteryMonitorAdapter, DemoGpsAdapter, DemoPayloadSecurityAdapter,
    DemoTemperatureSensorAdapter,
)

_command_gate = SupervisoryCommandGate(flight_ops_enabled=FLIGHT_OPS_ENABLED)

AIRCRAFT_ADAPTERS: dict[str, type] = {"demo": DemoAircraftAdapter}
GPS_ADAPTERS: dict[str, type] = {"demo-gps": DemoGpsAdapter}
TEMPERATURE_ADAPTERS: dict[str, type] = {"demo-temperature": DemoTemperatureSensorAdapter}
BATTERY_ADAPTERS: dict[str, type] = {"demo-battery": DemoBatteryMonitorAdapter}
PAYLOAD_SECURITY_ADAPTERS: dict[str, type] = {"demo-payload-security": DemoPayloadSecurityAdapter}


def register_adapter(family: str, key: str, cls) -> None:
    """Register a new hardware adapter at application start-up (for example in a plugin module)."""
    table = {
        "aircraft": AIRCRAFT_ADAPTERS, "gps": GPS_ADAPTERS, "temperature": TEMPERATURE_ADAPTERS,
        "battery": BATTERY_ADAPTERS, "payload_security": PAYLOAD_SECURITY_ADAPTERS,
    }.get(family)
    if table is None:
        raise ValueError(f"Unknown adapter family: {family}")
    table[key] = cls


def get_aircraft_adapter(aircraft):
    cls = AIRCRAFT_ADAPTERS.get(aircraft.adapter or "demo") or DemoAircraftAdapter
    return cls()


def adapter_catalogue() -> dict:
    return {
        "aircraft": sorted(AIRCRAFT_ADAPTERS.keys()),
        "gps": sorted(GPS_ADAPTERS.keys()),
        "temperature": sorted(TEMPERATURE_ADAPTERS.keys()),
        "battery": sorted(BATTERY_ADAPTERS.keys()),
        "payload_security": sorted(PAYLOAD_SECURITY_ADAPTERS.keys()),
    }


def command_gate() -> SupervisoryCommandGate:
    return _command_gate
