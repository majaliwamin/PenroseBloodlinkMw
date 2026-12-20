from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models.entities import Aircraft, ColdChainCompartment
from ..schemas.common import AircraftIn, AircraftOut
from ..services.audit import log_action

router = APIRouter(prefix="/api/aircraft", tags=["aircraft"])

@router.get("", response_model=list[AircraftOut])
def list_aircraft(db: Session = Depends(get_db), user=Depends(get_current_user)):
    return db.query(Aircraft).order_by(Aircraft.registration).all()

@router.post("", response_model=AircraftOut)
def create_aircraft(payload: AircraftIn, db: Session = Depends(get_db), user=Depends(require_roles("admin","aviation_supervisor"))):
    if db.query(Aircraft).filter(Aircraft.registration == payload.registration).first():
        raise HTTPException(400, "Registration exists")
    a = Aircraft(**payload.model_dump())
    db.add(a); db.flush()
    # auto-create the two required independent compartments
    db.add(ColdChainCompartment(aircraft_id=a.id, compartment_number=1, name="RBC Compartment", product_type="PRBC", sensor_id=f"{a.registration}-S1-RBC", target_min_c=2.0, target_max_c=10.0, current_temp_c=4.0, status="normal", is_demo=True))
    db.add(ColdChainCompartment(aircraft_id=a.id, compartment_number=2, name="Platelet Compartment", product_type="PLATELETS", sensor_id=f"{a.registration}-S2-PLT", target_min_c=20.0, target_max_c=24.0, current_temp_c=22.0, status="normal", is_demo=True))
    log_action(db, username=user.username, action="create_aircraft", entity_type="aircraft", entity_id=a.registration)
    db.commit(); db.refresh(a)
    return a

@router.patch("/{aircraft_id}/status", response_model=AircraftOut)
def update_status(aircraft_id: int, status: str, battery_percent: float | None = None, db: Session = Depends(get_db), user=Depends(require_roles("admin","aviation_supervisor","dispatcher"))):
    a = db.query(Aircraft).get(aircraft_id)
    if not a: raise HTTPException(404, "Not found")
    a.status = status
    if battery_percent is not None: a.battery_percent = battery_percent
    log_action(db, username=user.username, action="update_aircraft_status", entity_type="aircraft", entity_id=a.registration, details=f"status={status} battery={a.battery_percent}")
    db.commit(); db.refresh(a)
    return a
