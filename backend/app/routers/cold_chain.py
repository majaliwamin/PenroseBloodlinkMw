from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import datetime, timedelta
import random
from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models.entities import ColdChainCompartment, TemperatureReading, Alert
from ..schemas.common import CompartmentOut, TemperatureReadingOut
from ..services.audit import log_action

router = APIRouter(prefix="/api/cold-chain", tags=["cold-chain"])

@router.get("/compartments", response_model=list[CompartmentOut])
def list_compartments(db: Session = Depends(get_db), user=Depends(get_current_user)):
    comps = db.query(ColdChainCompartment).all()
    out = []
    for c in comps:
        item = CompartmentOut.model_validate(c)
        out.append(CompartmentOut(**{**item.model_dump(), "aircraft_registration": c.aircraft.registration if c.aircraft else None}))
    return out

@router.get("/compartments/{compartment_id}/readings", response_model=list[TemperatureReadingOut])
def readings(compartment_id: int, limit: int = 50, db: Session = Depends(get_db), user=Depends(get_current_user)):
    return db.query(TemperatureReading).filter(TemperatureReading.compartment_id==compartment_id).order_by(TemperatureReading.recorded_at.desc()).limit(limit).all()

@router.post("/compartments/{compartment_id}/readings", response_model=TemperatureReadingOut)
def add_reading(compartment_id: int, temperature_c: float, sensor_id: str | None = None, db: Session = Depends(get_db), user=Depends(require_roles("admin","hospital_ops","dispatcher"))):
    c = db.query(ColdChainCompartment).get(compartment_id)
    if not c: raise HTTPException(404, "Compartment not found")
    reading = TemperatureReading(compartment_id=compartment_id, sensor_id=sensor_id or c.sensor_id, temperature_c=temperature_c, is_demo=True)
    c.current_temp_c = temperature_c
    c.last_reading_at = datetime.utcnow()
    # status evaluation
    if temperature_c < c.target_min_c or temperature_c > c.target_max_c:
        c.status = "breach"
        db.add(Alert(severity="critical", category="cold_chain", title=f"Temperature breach - {c.name}", message=f"{c.name} reading {temperature_c:.1f}°C outside {c.target_min_c}-{c.target_max_c}°C (sensor {c.sensor_id}) [DEMO]", source="cold-chain-monitor", related_entity_type="compartment", related_entity_id=c.id, is_demo=True))
    elif temperature_c < c.target_min_c + 0.5 or temperature_c > c.target_max_c - 0.5:
        c.status = "warning"
    else:
        c.status = "normal"
    db.add(reading)
    log_action(db, username=user.username, action="record_temperature", entity_type="compartment", entity_id=str(c.id), details=f"{temperature_c}C")
    db.commit(); db.refresh(reading)
    return reading

@router.post("/compartments/{compartment_id}/simulate")
def simulate(compartment_id: int, mode: str = "normal", db: Session = Depends(get_db), user=Depends(require_roles("admin","hospital_ops","dispatcher"))):
    c = db.query(ColdChainCompartment).get(compartment_id)
    if not c: raise HTTPException(404, "Compartment not found")
    if mode == "breach_high":
        temp = c.target_max_c + 2.5
    elif mode == "breach_low":
        temp = c.target_min_c - 2.0
    elif mode == "sensor_disconnect":
        c.status = "sensor_disconnected"
        c.last_reading_at = datetime.utcnow()
        db.add(Alert(severity="warning", category="cold_chain", title=f"Sensor disconnected - {c.name}", message=f"Sensor {c.sensor_id} disconnected for {c.name} [DEMO]. Manual verification required.", source="cold-chain-monitor", related_entity_type="compartment", related_entity_id=c.id, is_demo=True))
        log_action(db, username=user.username, action="simulate_sensor_disconnect", entity_type="compartment", entity_id=str(c.id))
        db.commit()
        return {"ok": True, "status": c.status, "is_demo": True}
    else:
        mid = (c.target_min_c + c.target_max_c) / 2
        temp = round(mid + random.uniform(-0.5, 0.5), 1)
    # reuse add logic
    reading = TemperatureReading(compartment_id=compartment_id, sensor_id=c.sensor_id, temperature_c=temp, is_demo=True)
    c.current_temp_c = temp
    c.last_reading_at = datetime.utcnow()
    if temp < c.target_min_c or temp > c.target_max_c:
        c.status = "breach"
        db.add(Alert(severity="critical", category="cold_chain", title=f"Temperature breach - {c.name}", message=f"{c.name} reading {temp:.1f}°C outside {c.target_min_c}-{c.target_max_c}°C (sensor {c.sensor_id}) [DEMO]", source="cold-chain-monitor", related_entity_type="compartment", related_entity_id=c.id, is_demo=True))
    else:
        c.status = "normal"
    db.add(reading)
    log_action(db, username=user.username, action="simulate_temperature", entity_type="compartment", entity_id=str(c.id), details=f"mode={mode} temp={temp}")
    db.commit()
    return {"ok": True, "temperature_c": temp, "status": c.status, "is_demo": True}
