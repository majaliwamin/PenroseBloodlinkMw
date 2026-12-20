from __future__ import annotations
from dataclasses import dataclass
from typing import Protocol, Optional


@dataclass
class BatteryStatus:
    aircraft_registration: str
    percent: float
    voltage_v: Optional[float] = None
    charging: bool = False
    is_demo: bool = True


class BatteryMonitorAdapter(Protocol):
    def get_status(self, aircraft_registration: str) -> BatteryStatus:
        ...


class DemoBatteryMonitorAdapter:
    def get_status(self, aircraft_registration: str) -> BatteryStatus:
        return BatteryStatus(aircraft_registration=aircraft_registration, percent=75.0, is_demo=True)
