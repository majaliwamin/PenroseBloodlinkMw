from __future__ import annotations
from dataclasses import dataclass
from typing import Protocol, Optional


@dataclass
class LockStatus:
    aircraft_registration: str
    compartment_number: int
    locked: bool
    tamper_detected: bool = False
    seal_id: Optional[str] = None
    is_demo: bool = True


class PayloadLockAdapter(Protocol):
    def get_status(self, *, aircraft_registration: str, compartment_number: int) -> LockStatus:
        ...
    # NOTE: Physical unlock commands must be governed by approved SOP and safety controls.
    # No unauthorized command path should be implemented here.


class DemoPayloadLockAdapter:
    def get_status(self, *, aircraft_registration: str, compartment_number: int) -> LockStatus:
        return LockStatus(aircraft_registration=aircraft_registration, compartment_number=compartment_number, locked=True, is_demo=True)
