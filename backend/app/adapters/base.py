"""Hardware adapter interfaces.

Each physical subsystem (aircraft, GPS, temperature sensor, battery monitor, payload security) has
an abstract adapter. The rest of the application talks only to these interfaces, so a new drone
manufacturer, GPS receiver, sensor or lock can be added as a new adapter module without changing
the application, database schema or API.

Safety: adapters are READ-ONLY for flight control. This system is supervisory. Command methods are
routed through SupervisoryCommandGate, which refuses real commands while flight operations are
disabled (config.FLIGHT_OPS_ENABLED = False).
"""
from abc import ABC, abstractmethod
from dataclasses import dataclass, field


class FlightCommandBlockedError(RuntimeError):
    """Raised when any real flight command is attempted while flight operations are disabled."""


class AdapterNotConfiguredError(RuntimeError):
    pass


@dataclass
class AircraftInfo:
    manufacturer: str
    model: str
    firmware: str
    source: str = "demo"
    simulated: bool = True


@dataclass
class TelemetrySample:
    aircraft_id: str
    lat: float
    lng: float
    altitude_m: float
    speed_kmh: float
    heading_deg: float
    battery_pct: int
    at: str
    source: str = "demo"
    simulated: bool = True


@dataclass
class SensorSample:
    sensor_id: str
    compartment_id: str
    temp_c: float | None
    connected: bool
    at: str
    source: str = "demo"
    simulated: bool = True
    sequence: int | None = None
    device_timestamp: str = ""
    firmware: str = ""
    calibration_reference: str = ""


@dataclass
class BatterySample:
    aircraft_id: str
    pct: int
    at: str
    source: str = "demo"
    simulated: bool = True
    health_pct: float | None = None
    sequence: int | None = None


@dataclass
class PayloadSecurityState:
    payload_serial: str
    locked: bool
    sealed: bool
    source: str = "demo"
    simulated: bool = True
    events: list = field(default_factory=list)
    lock_state_verified: bool = False
    seal_id: str = ""


class AircraftAdapter(ABC):
    """Flight-controller / autopilot link (supervisory, read telemetry only)."""

    kind = "generic-aircraft"

    @abstractmethod
    def info(self, aircraft) -> AircraftInfo: ...

    @abstractmethod
    def telemetry(self, aircraft) -> TelemetrySample: ...

    def command(self, aircraft, command: str, payload: dict | None = None) -> None:
        raise FlightCommandBlockedError("Flight commands are routed through SupervisoryCommandGate.")


class GpsAdapter(ABC):
    kind = "generic-gps"

    @abstractmethod
    def position(self, aircraft) -> TelemetrySample: ...


class TemperatureSensorAdapter(ABC):
    kind = "generic-temperature"

    @abstractmethod
    def read(self, compartment) -> SensorSample: ...


class BatteryMonitorAdapter(ABC):
    kind = "generic-battery"

    @abstractmethod
    def status(self, aircraft) -> BatterySample: ...


class PayloadSecurityAdapter(ABC):
    kind = "generic-payload-security"

    @abstractmethod
    def state(self, aircraft, payload_serial: str) -> PayloadSecurityState: ...


class SupervisoryCommandGate:
    """Single entry point for any command that would reach an aircraft.

    With FLIGHT_OPS_ENABLED = False every real command raises FlightCommandBlockedError. Advisories
    for the human pilot are recorded as messages only; they are never sent to an aircraft.
    """

    def __init__(self, flight_ops_enabled: bool):
        self._enabled = flight_ops_enabled
        self.blocked_attempts: list[dict] = []

    def execute(self, aircraft_code: str, command: str, payload: dict | None = None) -> None:
        attempt = {"aircraft": aircraft_code, "command": command, "payload": payload or {}}
        if not self._enabled:
            self.blocked_attempts.append(attempt)
            raise FlightCommandBlockedError(
                "Real flight commands are disabled. The twin is a supervisory system and must not issue flight commands."
            )
        raise FlightCommandBlockedError(
            "No approved flight-command channel exists. A certified command interface must be integrated and validated first."
        )
