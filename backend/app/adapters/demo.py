"""DEMO adapters. They read from the database (which holds DEMO data) and never touch hardware.

To integrate a real subsystem, copy one of these classes into a new module, implement the same
interface with the vendor SDK, and register it in adapters/registry.py.
"""
from ..utils import iso, now_iso
from .base import (
    AircraftAdapter, AircraftInfo, BatteryMonitorAdapter, BatterySample, GpsAdapter,
    PayloadSecurityAdapter, PayloadSecurityState, SensorSample, TelemetrySample, TemperatureSensorAdapter,
)


class DemoAircraftAdapter(AircraftAdapter):
    kind = "demo"

    def info(self, aircraft) -> AircraftInfo:
        return AircraftInfo(manufacturer=aircraft.manufacturer or "Demo", model=aircraft.model or "Demo", firmware=aircraft.firmware or "sim", source="demo", simulated=True)

    def telemetry(self, aircraft) -> TelemetrySample:
        return TelemetrySample(
            aircraft_id=aircraft.id, lat=aircraft.lat, lng=aircraft.lng, altitude_m=aircraft.altitude_m,
            speed_kmh=aircraft.speed_kmh, heading_deg=aircraft.heading_deg, battery_pct=aircraft.battery_pct,
            at=aircraft.last_seen or now_iso(), source="demo", simulated=True,
        )


class DemoGpsAdapter(GpsAdapter):
    kind = "demo-gps"

    def position(self, aircraft) -> TelemetrySample:
        return DemoAircraftAdapter().telemetry(aircraft)


class DemoTemperatureSensorAdapter(TemperatureSensorAdapter):
    kind = "demo-temperature"

    def read(self, compartment) -> SensorSample:
        return SensorSample(
            sensor_id=compartment.sensor_id, compartment_id=compartment.id,
            temp_c=compartment.current_temp_c if compartment.sensor_connected else None,
            connected=bool(compartment.sensor_connected),
            at=compartment.last_reading_at or iso(), source="demo", simulated=True,
        )


class DemoBatteryMonitorAdapter(BatteryMonitorAdapter):
    kind = "demo-battery"

    def status(self, aircraft) -> BatterySample:
        return BatterySample(aircraft_id=aircraft.id, pct=aircraft.battery_pct, at=aircraft.last_seen or now_iso(), source="demo", simulated=True)


class DemoPayloadSecurityAdapter(PayloadSecurityAdapter):
    kind = "demo-payload-security"

    def state(self, aircraft, payload_serial: str) -> PayloadSecurityState:
        locked = aircraft.status in ("IN_FLIGHT", "DISPATCHED")
        return PayloadSecurityState(payload_serial=payload_serial, locked=locked, sealed=locked, source="demo", simulated=True, events=[])
