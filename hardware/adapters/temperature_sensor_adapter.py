from __future__ import annotations
from dataclasses import dataclass
from typing import Protocol, Optional


@dataclass
class TemperatureReadingSample:
    sensor_id: str
    compartment_number: int
    temperature_c: float
    timestamp_utc: Optional[str] = None
    is_demo: bool = True


class TemperatureSensorAdapter(Protocol):
    def read(self, *, aircraft_registration: str, compartment_number: int, sensor_id: str) -> TemperatureReadingSample:
        ...


class DemoTemperatureSensorAdapter:
    def read(self, *, aircraft_registration: str, compartment_number: int, sensor_id: str) -> TemperatureReadingSample:
        # DEMO ONLY - static sample; real sensor integration requires calibration/validation.
        temp = 4.5 if compartment_number == 1 else 22.0
        return TemperatureReadingSample(sensor_id=sensor_id, compartment_number=compartment_number, temperature_c=temp, is_demo=True)
