"""Cold-chain monitor: two independent compartments per aircraft, sensor readings and alerts."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import models as m
from ..database import get_db
from ..safety import compartment_status, evaluate_reading
from ..security import (
    ROLE_ADMIN, ROLE_AVIATION_OPERATOR, ROLE_BLOOD_BANK_OFFICER, add_alert, audit, get_current_user, require_roles,
)
from ..utils import iso, new_id, now_iso, parse_iso, utcnow

router = APIRouter(prefix="/api/cold-chain", tags=["cold-chain"])


def reading_dict(r: m.CompartmentReading) -> dict:
    return {"id": r.id, "at": r.at, "temp_c": r.temp_c, "connected": bool(r.sensor_connected), "source": r.source}


def compartment_dict(db: Session, c: m.Compartment) -> dict:
    craft = db.get(m.Aircraft, c.aircraft_id)
    return {
        "id": c.id, "aircraft_id": c.aircraft_id, "aircraft_code": craft.code if craft else c.aircraft_id,
        "aircraft_status": craft.status if craft else "", "code": c.code, "label": c.label, "product": c.product,
        "sensor_id": c.sensor_id, "sensor_model": c.sensor_model, "min_c": c.min_c, "max_c": c.max_c, "target_c": c.target_c,
        "current_temp_c": c.current_temp_c, "sensor_connected": bool(c.sensor_connected), "last_reading_at": c.last_reading_at,
        "agitation": bool(c.agitation), "note": c.note, "status": compartment_status(c),
        "sensor_manufacturer": c.sensor_manufacturer, "sensor_serial": c.sensor_serial,
        "sensor_firmware": c.sensor_firmware, "calibration_status": c.calibration_status,
        "calibration_certificate": c.calibration_certificate, "calibrated_at": c.calibrated_at,
        "calibration_due_at": c.calibration_due_at, "power_status": c.power_status,
        "agitation_status": c.agitation_status,
        "within_range": compartment_status(c) == "NORMAL",
    }


@router.get("")
def overview(db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    comps = db.query(m.Compartment).order_by(m.Compartment.aircraft_id, m.Compartment.code).all()
    out = []
    for c in comps:
        d = compartment_dict(db, c)
        readings = sorted(db.query(m.CompartmentReading).filter(m.CompartmentReading.compartment_id == c.id).all(), key=lambda r: r.at)
        d["readings"] = [reading_dict(r) for r in readings[-12:]]
        out.append(d)
    all_normal = all(x["status"] == "NORMAL" for x in out)
    return {"compartments": out, "all_normal": all_normal, "generated_at": iso(utcnow()),
            "disclaimer": "DEMO sensor readings. No real temperature sensor is connected."}


@router.get("/{compartment_id}/readings")
def readings(compartment_id: str, limit: int = 96, db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    c = db.get(m.Compartment, compartment_id)
    if not c:
        raise HTTPException(status_code=404, detail="Compartment not found.")
    rows = sorted(db.query(m.CompartmentReading).filter(m.CompartmentReading.compartment_id == c.id).all(), key=lambda r: r.at)
    return {"compartment": compartment_dict(db, c), "readings": [reading_dict(r) for r in rows[-max(1, min(limit, 500)):]]}


class ThresholdsIn(BaseModel):
    min_c: float = Field(ge=-50, le=60)
    max_c: float = Field(ge=-50, le=60)


@router.post("/{compartment_id}/thresholds")
def set_thresholds(compartment_id: str, body: ThresholdsIn, db: Session = Depends(get_db),
                   user: m.User = Depends(require_roles(ROLE_BLOOD_BANK_OFFICER, ROLE_ADMIN))):
    c = db.get(m.Compartment, compartment_id)
    if not c:
        raise HTTPException(status_code=404, detail="Compartment not found.")
    if body.min_c >= body.max_c:
        raise HTTPException(status_code=422, detail="min_c must be lower than max_c.")
    old = f"{c.min_c:g}-{c.max_c:g}"
    c.min_c, c.max_c = body.min_c, body.max_c
    audit(db, user, "COMPARTMENT_THRESHOLDS_CHANGED", "compartment", c.id,
          f"{c.label} range {old} -> {body.min_c:g}-{body.max_c:g} °C. DEMO thresholds: clinical approval required before real use.")
    if c.sensor_connected and c.current_temp_c is not None and not body.min_c <= c.current_temp_c <= body.max_c:
        result = evaluate_reading(c, c.current_temp_c, True)
        if result["alert"]:
            alert = result["alert"]
            add_alert(db, alert["severity"], alert["category"], alert["title"], alert["message"], alert["source_ref"])
    db.commit()
    return compartment_dict(db, c)


class IngestIn(BaseModel):
    compartment_id: str | None = None
    sensor_id: str | None = None
    temp_c: float | None = Field(default=None, ge=-60, le=120)
    connected: bool = True


@router.post("/ingest")
def ingest(body: IngestIn, db: Session = Depends(get_db),
           user: m.User = Depends(require_roles(ROLE_AVIATION_OPERATOR, ROLE_ADMIN))):
    """Sensor ingestion entry point for a temperature sensor adapter (DEMO adapter posts here)."""
    c = None
    if body.compartment_id:
        c = db.get(m.Compartment, body.compartment_id)
    if c is None and body.sensor_id:
        c = db.query(m.Compartment).filter(m.Compartment.sensor_id == body.sensor_id).first()
    if c is None:
        raise HTTPException(status_code=404, detail="Compartment or sensor not found.")
    now = utcnow()
    connected = bool(body.connected)
    temp = body.temp_c if connected else None
    result = evaluate_reading(c, temp, connected)
    db.add(m.CompartmentReading(id=new_id("rdg"), compartment_id=c.id, at=iso(now), temp_c=temp, sensor_connected=1 if connected else 0, source="ingest"))
    c.sensor_connected = 1 if connected else 0
    if connected and temp is not None:
        c.current_temp_c = round(temp, 1)
    c.last_reading_at = iso(now)
    alert_created = False
    if result["alert"]:
        a = result["alert"]
        alert_created = add_alert(db, a["severity"], a["category"], a["title"], a["message"], a["source_ref"])
    audit(db, user, "SENSOR_READING_INGESTED", "compartment", c.id,
          f"{c.sensor_id}: {'disconnected' if not connected else f'{temp} C'} -> {result['status']}.")
    db.commit()
    return {"compartment": compartment_dict(db, c), "status": result["status"], "alert_created": alert_created}



class CompartmentEvidenceIn(BaseModel):
    sensor_manufacturer: str = Field(default="", max_length=120)
    sensor_serial: str = Field(default="", max_length=120)
    sensor_firmware: str = Field(default="", max_length=120)
    calibration_status: str = Field(default="NOT_VERIFIED", pattern="^(NOT_VERIFIED|VALID|EXPIRED|FAILED)$")
    calibration_certificate: str = Field(default="", max_length=200)
    calibrated_at: str = ""
    calibration_due_at: str = ""
    power_status: str = Field(default="NOT_VERIFIED", pattern="^(NOT_VERIFIED|OPERATIONAL|FAULT)$")
    agitation_status: str = Field(default="NOT_VERIFIED", pattern="^(NOT_VERIFIED|OPERATIONAL|FAULT|NOT_APPLICABLE)$")


@router.patch("/{compartment_id}/evidence")
def update_compartment_evidence(compartment_id: str, body: CompartmentEvidenceIn,
                                db: Session = Depends(get_db),
                                user: m.User = Depends(require_roles(ROLE_ADMIN, ROLE_AVIATION_OPERATOR))):
    comp = db.get(m.Compartment, compartment_id)
    if not comp:
        raise HTTPException(status_code=404, detail="Compartment not found.")
    if body.calibration_status == "VALID":
        if not body.calibration_certificate or not body.calibrated_at or not body.calibration_due_at:
            raise HTTPException(status_code=422, detail="A VALID calibration requires certificate, calibration date and due date references.")
        calibrated = parse_iso(body.calibrated_at)
        due = parse_iso(body.calibration_due_at)
        if not calibrated or not due or due <= calibrated:
            raise HTTPException(status_code=422, detail="Calibration dates must be valid ISO-8601 timestamps and due date must follow calibration date.")
    comp.sensor_manufacturer = body.sensor_manufacturer
    comp.sensor_serial = body.sensor_serial
    comp.sensor_firmware = body.sensor_firmware
    comp.calibration_status = body.calibration_status
    comp.calibration_certificate = body.calibration_certificate
    comp.calibrated_at = body.calibrated_at
    comp.calibration_due_at = body.calibration_due_at
    comp.power_status = body.power_status
    comp.agitation_status = body.agitation_status
    audit(db, user, "COMPARTMENT_EVIDENCE_UPDATED", "compartment", comp.id,
          f"Sensor {comp.sensor_serial or comp.sensor_id}; calibration={comp.calibration_status}; power={comp.power_status}; agitation={comp.agitation_status}.")
    db.commit()
    return compartment_dict(db, comp)
