from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models.entities import Alert
from ..schemas.common import AlertOut, AlertIn
from ..services.audit import log_action

router = APIRouter(prefix="/api/alerts", tags=["alerts"])

@router.get("", response_model=list[AlertOut])
def list_alerts(status: str | None = None, db: Session = Depends(get_db), user=Depends(get_current_user)):
    q = db.query(Alert)
    if status: q = q.filter(Alert.status == status)
    return q.order_by(Alert.created_at.desc()).limit(100).all()

@router.post("", response_model=AlertOut)
def create_alert(payload: AlertIn, db: Session = Depends(get_db), user=Depends(require_roles("admin","dispatcher","hospital_ops"))):
    a = Alert(**payload.model_dump())
    db.add(a)
    log_action(db, username=user.username, action="create_alert", entity_type="alert", entity_id="", details=payload.title)
    db.commit(); db.refresh(a)
    return a

@router.patch("/{alert_id}/ack", response_model=AlertOut)
def ack(alert_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    a = db.query(Alert).get(alert_id)
    if not a: raise HTTPException(404, "Not found")
    a.status = "acknowledged"
    log_action(db, username=user.username, action="ack_alert", entity_type="alert", entity_id=str(a.id))
    db.commit(); db.refresh(a)
    return a

@router.patch("/{alert_id}/resolve", response_model=AlertOut)
def resolve(alert_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    a = db.query(Alert).get(alert_id)
    if not a: raise HTTPException(404, "Not found")
    a.status = "resolved"
    log_action(db, username=user.username, action="resolve_alert", entity_type="alert", entity_id=str(a.id))
    db.commit(); db.refresh(a)
    return a
