from __future__ import annotations
from dataclasses import dataclass
from typing import Protocol, Optional


@dataclass
class GpsFix:
    latitude: float
    longitude: float
    altitude_m: Optional[float] = None
    groundspeed_mps: Optional[float] = None
    heading_deg: Optional[float] = None
    timestamp_utc: Optional[str] = None
    is_demo: bool = True


class GpsAdapter(Protocol):
    """Read-only/supervisory GPS telemetry interface."""

    def get_fix(self, aircraft_registration: str) -> GpsFix:
        ...


class DemoGpsAdapter:
    def get_fix(self, aircraft_registration: str) -> GpsFix:
        # DEMO ONLY - not real telemetry
        return GpsFix(latitude=-15.7861, longitude=35.0058, is_demo=True)
