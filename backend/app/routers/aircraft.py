"""Aircraft, two-compartment medical carrier, maintenance and supervisory command gate."""
import json
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import models as m
from ..adapters.base import FlightCommandBlockedError
from ..adapters.registry import adapter_catalogue, command_gate, get_aircraft_adapter
from ..config import FLIGHT_OPS_ENABLED, REAL_BLOOD_TRANSPORT_ENABLED
from ..database import get_db
from ..safety import REAL_FLIGHT_DISABLED_MESSAGE, compartment_status
from ..security import ROLE_ADMIN, ROLE_AVIATION_OPERATOR, add_alert, audit, get_current_user, require_roles
from ..utils import ago, iso, new_id, now_iso, utcnow

router = APIRouter(prefix="/api/aircraft", tags=["aircraft"])

PENDING_APPROVALS = {"aviation": "PENDING", "clinical": "PENDING", "engineering": "PENDING", "institutional": "PENDING"}


def compartment_brief(c: m.Compartment) -> dict:
    return {
        "id": c.id, "code": c.code, "label": c.label, "product": c.product, "sensor_id": c.sensor_id,
        "sensor_model": c.sensor_model, "min_c": c.min_c, "max_c": c.max_c, "target_c": c.target_c,
        "current_temp_c": c.current_temp_c, "sensor_connected": bool(c.sensor_connected),
        "last_reading_at": c.last_reading_at, "agitation": bool(c.agitation), "note": c.note, "status": compartment_status(c),
    }


def aircraft_dict(db: Session, a: m.Aircraft) -> dict:
    comps = db.query(m.Compartment).filter(m.Compartment.aircraft_id == a.id).order_by(m.Compartment.code).all()
    adapter = get_aircraft_adapter(a)
    info = adapter.info(a)
    try:
        approvals = json.loads(a.approvals_json or "{}")
    except ValueError:
        approvals = {}
    return {
        "id": a.id, "code": a.code, "name": a.name, "model": a.model, "manufacturer": a.manufacturer, "status": a.status,
        "battery_pct": a.battery_pct, "firmware": a.firmware, "adapter": a.adapter, "adapter_info": {"manufacturer": info.manufacturer, "model": info.model, "firmware": info.firmware, "source": info.source, "simulated": info.simulated},
        "total_flight_minutes": a.total_flight_minutes, "cycles": a.cycles, "last_maintenance": a.last_maintenance,
        "next_maintenance_due": a.next_maintenance_due, "payload_serial": a.payload_serial, "approvals": approvals,
        "lat": a.lat, "lng": a.lng, "altitude_m": a.altitude_m, "speed_kmh": a.speed_kmh, "last_seen": a.last_seen,
        "registration_number": a.registration_number, "approval_status": a.approval_status,
        "maintenance_status": a.maintenance_status, "battery_health_pct": a.battery_health_pct,
        "max_payload_g": a.max_payload_g, "max_range_km": a.max_range_km,
        "registration_evidence_ref": a.registration_evidence_ref, "approval_evidence_ref": a.approval_evidence_ref,
        "maintenance_evidence_ref": a.maintenance_evidence_ref, "battery_health_evidence_ref": a.battery_health_evidence_ref,
        "payload_limit_evidence_ref": a.payload_limit_evidence_ref,
        "notes": a.notes, "compartments": [compartment_brief(c) for c in comps],
        "real_flight_enabled": FLIGHT_OPS_ENABLED, "real_transport_enabled": REAL_BLOOD_TRANSPORT_ENABLED,
    }


@router.get("")
def list_aircraft(db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    rows = db.query(m.Aircraft).order_by(m.Aircraft.code).all()
    return {
        "aircraft": [aircraft_dict(db, a) for a in rows],
        "real_flight_enabled": FLIGHT_OPS_ENABLED,
        "real_transport_enabled": REAL_BLOOD_TRANSPORT_ENABLED,
        "adapters": adapter_catalogue(),
        "approval_note": "Aviation, clinical, engineering and institutional approvals are recorded as PENDING. Real flights and real blood transport stay disabled.",
    }


@router.get("/adapters")
def adapters(user: m.User = Depends(get_current_user)):
    return {"adapters": adapter_catalogue(), "real_flight_enabled": FLIGHT_OPS_ENABLED}


class AircraftIn(BaseModel):
    code: str = Field(min_length=2, max_length=16, pattern=r"^[A-Za-z0-9-]+$")
    name: str = Field(default="", max_length=80)
    model: str = Field(default="Penrose BloodlinkMw (demo carrier)", max_length=80)
    manufacturer: str = Field(default="Demo manufacturer", max_length=80)
    adapter: str = "demo"
    payload_serial: str = Field(default="PLD-2C-XXXX", max_length=40)
    notes: str = Field(default="", max_length=400)


class AircraftPatch(BaseModel):
    name: str | None = Field(default=None, max_length=80)
    model: str | None = Field(default=None, max_length=80)
    manufacturer: str | None = Field(default=None, max_length=80)
    firmware: str | None = Field(default=None, max_length=40)
    adapter: str | None = Field(default=None, max_length=40)
    notes: str | None = Field(default=None, max_length=400)
    registration_number: str | None = Field(default=None, max_length=120)
    approval_status: str | None = Field(default=None, pattern="^(NOT_VERIFIED|VERIFIED|NOT_APPROVED)$")
    maintenance_status: str | None = Field(default=None, pattern="^(NOT_VERIFIED|SERVICEABLE|UNSERVICEABLE)$")
    battery_health_pct: float | None = Field(default=None, ge=0, le=100)
    max_payload_g: float | None = Field(default=None, gt=0)
    max_range_km: float | None = Field(default=None, gt=0)
    registration_evidence_ref: str | None = Field(default=None, max_length=200)
    approval_evidence_ref: str | None = Field(default=None, max_length=200)
    maintenance_evidence_ref: str | None = Field(default=None, max_length=200)
    battery_health_evidence_ref: str | None = Field(default=None, max_length=200)
    payload_limit_evidence_ref: str | None = Field(default=None, max_length=200)


class MaintenanceIn(BaseModel):
    note: str = Field(min_length=3, max_length=400)
    interval_days: int = Field(default=30, ge=1, le=365)


class CommandIn(BaseModel):
    command: str = Field(min_length=2, max_length=60)
    args: dict = Field(default_factory=dict)


class AdvisoryIn(BaseModel):
    message: str = Field(min_length=3, max_length=400)


@router.post("", status_code=201)
def register_aircraft(body: AircraftIn, db: Session = Depends(get_db),
                      user: m.User = Depends(require_roles(ROLE_AVIATION_OPERATOR, ROLE_ADMIN))):
    code = body.code.upper()
    if db.get(m.Aircraft, code) or db.query(m.Aircraft).filter(m.Aircraft.code == code).first():
        raise HTTPException(status_code=409, detail=f"Aircraft {code} is already registered.")
    if body.adapter not in adapter_catalogue()["aircraft"]:
        raise HTTPException(status_code=422, detail=f"Unknown adapter. Available: {', '.join(adapter_catalogue()['aircraft'])} (demo only in this release).")
    now = utcnow()
    a = m.Aircraft(
        id=code, code=code, name=body.name or f"Drone #{code}", model=body.model, manufacturer=body.manufacturer,
        status="STANDBY", battery_pct=100, firmware="sim-1.2.0", adapter=body.adapter, total_flight_minutes=0, cycles=0,
        last_maintenance=iso(now), next_maintenance_due=iso(now + timedelta(days=30)), payload_serial=body.payload_serial,
        approvals_json=json.dumps(PENDING_APPROVALS), lat=-15.786, lng=35.006, altitude_m=0, speed_kmh=0, heading_deg=0,
        last_seen=iso(now), created_at=iso(now), notes=body.notes or "Registered DEMO aircraft with a two-compartment carrier.",
    )
    db.add(a)
    # Every carrier starts with two independent compartments.
    db.add(m.Compartment(
        id=f"{code}-C1", aircraft_id=code, code="C1", label="RBC Compartment", product="PRBC", sensor_id=f"TMP-{code}-01",
        sensor_model="Demo dual-thermistor probe (not a real device)", min_c=2.0, max_c=10.0, target_c=4.0, current_temp_c=4.0,
        sensor_connected=1, last_reading_at=iso(now), agitation=0, note="Reference range 2–10 °C. Transfusion medicine approval pending.",
    ))
    db.add(m.Compartment(
        id=f"{code}-C2", aircraft_id=code, code="C2", label="Platelet Compartment", product="PLATELETS", sensor_id=f"TMP-{code}-02",
        sensor_model="Demo dual-thermistor probe (not a real device)", min_c=20.0, max_c=24.0, target_c=22.0, current_temp_c=22.0,
        sensor_connected=1, last_reading_at=iso(now), agitation=1, note="Reference range 20–24 °C from the dashboard reference. Clinical profile approval pending.",
    ))
    audit(db, user, "AIRCRAFT_REGISTERED", "aircraft", code, f"{a.name} ({body.model}) registered with 2 compartments. DEMO record.")
    db.commit()
    return aircraft_dict(db, a)


def _find(db: Session, ref: str) -> m.Aircraft:
    a = db.get(m.Aircraft, ref) or db.query(m.Aircraft).filter(m.Aircraft.code == ref).first()
    if not a:
        raise HTTPException(status_code=404, detail="Aircraft not found.")
    return a


@router.get("/{ref}")
def get_aircraft(ref: str, db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    return aircraft_dict(db, _find(db, ref))


@router.patch("/{ref}")
def update_aircraft(ref: str, body: AircraftPatch, db: Session = Depends(get_db),
                    user: m.User = Depends(require_roles(ROLE_AVIATION_OPERATOR, ROLE_ADMIN))):
    a = _find(db, ref)
    data = body.model_dump(exclude_unset=True)
    if "adapter" in data and data["adapter"] not in adapter_catalogue()["aircraft"]:
        raise HTTPException(status_code=422, detail="Unknown adapter.")
    if data.get("approval_status") == "VERIFIED" and not (data.get("approval_evidence_ref") or a.approval_evidence_ref):
        raise HTTPException(status_code=422, detail="Verified aircraft approval requires a documentary evidence reference.")
    if data.get("maintenance_status") == "SERVICEABLE" and not (data.get("maintenance_evidence_ref") or a.maintenance_evidence_ref):
        raise HTTPException(status_code=422, detail="Serviceable status requires a maintenance release evidence reference.")
    if data.get("registration_number") and not (data.get("registration_evidence_ref") or a.registration_evidence_ref):
        raise HTTPException(status_code=422, detail="Aircraft registration number requires a documentary evidence reference.")
    for k, v in data.items():
        if v is not None:
            setattr(a, k, v)
    audit(db, user, "AIRCRAFT_UPDATED", "aircraft", a.code, f"Changed: {', '.join(k for k, v in data.items() if v is not None) or 'nothing'}.")
    db.commit()
    return aircraft_dict(db, a)


@router.post("/{ref}/maintenance-log")
def maintenance_log(ref: str, body: MaintenanceIn, db: Session = Depends(get_db),
                    user: m.User = Depends(require_roles(ROLE_AVIATION_OPERATOR, ROLE_ADMIN))):
    a = _find(db, ref)
    now = utcnow()
    a.last_maintenance = iso(now)
    a.next_maintenance_due = iso(now + timedelta(days=body.interval_days))
    audit(db, user, "AIRCRAFT_MAINTENANCE_LOGGED", "aircraft", a.code, f"{body.note} Next due {a.next_maintenance_due[:10]}.")
    db.commit()
    return aircraft_dict(db, a)


@router.post("/{ref}/command")
def send_command(ref: str, body: CommandIn, db: Session = Depends(get_db),
                 user: m.User = Depends(get_current_user)):
    """Any real flight command is refused. The system is supervisory and holds no command authority."""
    a = _find(db, ref)
    try:
        command_gate().execute(a.code, body.command.upper(), body.args)
    except FlightCommandBlockedError as exc:
        audit(db, user, "FLIGHT_COMMAND_BLOCKED", "aircraft", a.code, f"{body.command.upper()} blocked: {exc}")
        db.commit()
        raise HTTPException(status_code=423, detail={"code": "REAL_FLIGHT_OPS_DISABLED", "message": REAL_FLIGHT_DISABLED_MESSAGE})
    raise HTTPException(status_code=423, detail={"code": "REAL_FLIGHT_OPS_DISABLED", "message": REAL_FLIGHT_DISABLED_MESSAGE})


@router.post("/{ref}/advisory")
def aircraft_advisory(ref: str, body: AdvisoryIn, db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    """Record a supervisor message for the human pilot. It is not sent to the aircraft."""
    a = _find(db, ref)
    audit(db, user, "SUPERVISOR_ADVISORY_RECORDED", "aircraft", a.code, body.message)
    add_alert(db, "info", "aircraft", f"Supervisor advisory for {a.code} (not sent to aircraft)", f"{user.display_name}: {body.message}", a.code)
    db.commit()
    return {"recorded": True, "sent_to_aircraft": False, "note": "Advisory recorded. It was not sent to any aircraft."}
