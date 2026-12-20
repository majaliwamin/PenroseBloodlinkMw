from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models.entities import Hospital
from ..schemas.common import HospitalIn, HospitalOut
from ..services.audit import log_action

router = APIRouter(prefix="/api/hospitals", tags=["hospitals"])

@router.get("", response_model=list[HospitalOut])
def list_hospitals(db: Session = Depends(get_db), user=Depends(get_current_user)):
    return db.query(Hospital).order_by(Hospital.name).all()

@router.post("", response_model=HospitalOut)
def create_hospital(payload: HospitalIn, db: Session = Depends(get_db), user=Depends(require_roles("admin","hospital_ops"))):
    if db.query(Hospital).filter(Hospital.name == payload.name).first():
        raise HTTPException(400, "Hospital already exists")
    h = Hospital(**payload.model_dump())
    db.add(h)
    log_action(db, username=user.username, action="create_hospital", entity_type="hospital", entity_id=payload.name)
    db.commit(); db.refresh(h)
    return h

@router.put("/{hospital_id}", response_model=HospitalOut)
def update_hospital(hospital_id: int, payload: HospitalIn, db: Session = Depends(get_db), user=Depends(require_roles("admin","hospital_ops"))):
    h = db.query(Hospital).get(hospital_id)
    if not h: raise HTTPException(404, "Not found")
    for k,v in payload.model_dump().items(): setattr(h,k,v)
    log_action(db, username=user.username, action="update_hospital", entity_type="hospital", entity_id=h.name)
    db.commit(); db.refresh(h)
    return h
