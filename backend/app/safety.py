"""Safety gates and cold-chain evaluation rules.

Real flight commands and real blood transport stay disabled. These rules are code constants in
config.py and cannot be changed through the API or the user interface.
"""
from fastapi import HTTPException

from .config import FLIGHT_OPS_ENABLED, REAL_BLOOD_TRANSPORT_ENABLED

REAL_FLIGHT_DISABLED_MESSAGE = (
    "Real flight operations are disabled. They stay disabled until aviation, clinical, engineering "
    "and institutional approvals and validations are complete. Only the DEMO flight simulation is available."
)
REAL_TRANSPORT_DISABLED_MESSAGE = (
    "Real blood transport is disabled. DEMO records only."
)

COMPARTMENT_NORMAL = "NORMAL"
COMPARTMENT_EXCURSION = "EXCURSION"
COMPARTMENT_SENSOR_FAULT = "SENSOR_FAULT"
COMPARTMENT_NO_DATA = "NO_DATA"


def flight_ops_enabled() -> bool:
    return bool(FLIGHT_OPS_ENABLED)


def real_transport_enabled() -> bool:
    return bool(REAL_BLOOD_TRANSPORT_ENABLED)


def require_flight_ops_enabled() -> None:
    """Raise 423 for any real flight command. No code path currently passes this gate."""
    if not FLIGHT_OPS_ENABLED:
        raise HTTPException(
            status_code=423,
            detail={"code": "REAL_FLIGHT_OPS_DISABLED", "message": REAL_FLIGHT_DISABLED_MESSAGE},
        )


def compartment_status(comp) -> str:
    if not comp.sensor_connected:
        return COMPARTMENT_SENSOR_FAULT
    if comp.current_temp_c is None:
        return COMPARTMENT_NO_DATA
    if comp.min_c <= comp.current_temp_c <= comp.max_c:
        return COMPARTMENT_NORMAL
    return COMPARTMENT_EXCURSION


def evaluate_reading(comp, temp_c: float | None, connected: bool) -> dict:
    """Evaluate one sensor reading against the compartment range. Returns an evaluation dict.

    The caller saves the reading and creates the returned alert (if any).
    """
    result = {"status": COMPARTMENT_NORMAL, "alert": None}
    label = f"{comp.label} ({comp.sensor_id})"
    if not connected:
        result["status"] = COMPARTMENT_SENSOR_FAULT
        result["alert"] = {
            "severity": "critical", "category": "coldchain",
            "title": f"Sensor disconnected – {comp.sensor_id}",
            "message": (
                f"{label} on {comp.aircraft_id} is not reporting. Temperature is unavailable. "
                "Last known value is kept for reference. (DEMO simulation)"
            ),
            "source_ref": comp.id,
        }
        return result
    if temp_c is None:
        result["status"] = COMPARTMENT_NO_DATA
        return result
    if temp_c < comp.min_c or temp_c > comp.max_c:
        direction = "below" if temp_c < comp.min_c else "above"
        limit = comp.min_c if temp_c < comp.min_c else comp.max_c
        result["status"] = COMPARTMENT_EXCURSION
        result["alert"] = {
            "severity": "critical", "category": "coldchain",
            "title": f"Temperature excursion – {comp.label} ({comp.sensor_id})",
            "message": (
                f"Reading {temp_c:.1f} °C is {direction} the allowed range {comp.min_c:g}–{comp.max_c:g} °C "
                f"for {comp.product} (source: {label}). Stop issuing affected units and inform the blood bank. (DEMO simulation)"
            ),
            "source_ref": comp.id,
        }
    return result
