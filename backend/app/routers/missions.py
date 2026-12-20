from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import datetime
from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models.entities import Mission, Aircraft
from ..schemas.common import MissionIn, MissionOut
from ..services.audit import log_action

router = APIRouter(prefix="/api/missions", tags=["missions"])

def _out(m: Mission):
    return MissionOut(
        id=m.id, mission_code=m.mission_code, aircraft_id=m.aircraft_id, request_id=m.request_id,
        origin_name=m.origin_name, destination_name=m.destination_name, status=m.status, priority=m.priority,
        distance_km=m.distance_km, eta_minutes=m.eta_minutes, payload_description=m.payload_description, is_demo=m.is_demo,
        launched_at=m.launched_at, completed_at=m.completed_at, created_at=m.created_at,
        aircraft_registration=m.aircraft.registration if m.aircraft else None
    )

@router.get("", response_model=list[MissionOut])
def list_missions(status: str | None = None, db: Session = Depends(get_db), user=Depends(get_current_user)):
    q = db.query(Mission)
    if status: q = q.filter(Mission.status == status)
    return [_out(m) for m in q.order_by(Mission.created_at.desc()).all()]

@router.post("", response_model=MissionOut)
def create_mission(payload: MissionIn, db: Session = Depends(get_db), user=Depends(require_roles("admin","dispatcher","hospital_ops"))):
    code = f"PB-{db.query(Mission).count()+101:03d}"
    m = Mission(mission_code=code, **payload.model_dump())
    db.add(m)
    log_action(db, username=user.username, action="create_mission", entity_type="mission", entity_id=code, details=f"{m.origin_name} -> {m.destination_name}")
    db.commit(); db.refresh(m)
    return _out(m)

@router.patch("/{mission_id}/status", response_model=MissionOut)
def update_mission_status(mission_id: int, status: str, db: Session = Depends(get_db), user=Depends(require_roles("admin","dispatcher","hospital_ops","aviation_supervisor"))):
    m = db.query(Mission).get(mission_id)
    if not m: raise HTTPException(404, "Not found")
    # Safety: real dispatch is blocked in demo; we only allow state tracking labels
    allowed = {"planned","authorized_ground_only","in_progress","completed","aborted","cancelled"}
    if status not in allowed: raise HTTPException(400, f"Invalid status. Allowed: {sorted(allowed)}")
    m.status = status
    if status == "in_progress":
        m.launched_at = m.launched_at or datetime.utcnow()
        if m.aircraft: m.aircraft.status = "in_flight"
    if status in {"completed","aborted","cancelled"}:
        m.completed_at = m.completed_at or datetime.utcnow()
        if m.aircraft and m.aircraft.status == "in_flight":
            m.aircraft.status = "available"
    log_action(db, username=user.username, action="update_mission_status", entity_type="mission", entity_id=m.mission_code, details=status)
    db.commit(); db.refresh(m)
    return _out(m)
