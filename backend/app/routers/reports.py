from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func
from ..database import get_db
from ..deps import get_current_user
from ..models.entities import Mission, BloodUnit, DeliveryRequest, Alert, AuditLog

router = APIRouter(prefix="/api/reports", tags=["reports"])

@router.get("/summary")
def summary(db: Session = Depends(get_db), user=Depends(get_current_user)):
    missions_by_status = {s: (db.query(func.count(Mission.id)).filter(Mission.status==s).scalar() or 0) for s in ["planned","in_progress","completed","aborted","cancelled","authorized_ground_only"]}
    inventory_by_status = {s: (db.query(func.count(BloodUnit.id)).filter(BloodUnit.status==s).scalar() or 0) for s in ["available","reserved","in_transit","delivered","expired","quarantined"]}
    requests_by_status = {s: (db.query(func.count(DeliveryRequest.id)).filter(DeliveryRequest.status==s).scalar() or 0) for s in ["pending","approved","assigned","fulfilled","cancelled"]}
    alerts_by_severity = {s: (db.query(func.count(Alert.id)).filter(Alert.severity==s, Alert.status=="open").scalar() or 0) for s in ["info","warning","critical"]}
    return {
        "is_demo": True,
        "missions_by_status": missions_by_status,
        "inventory_by_status": inventory_by_status,
        "requests_by_status": requests_by_status,
        "open_alerts_by_severity": alerts_by_severity,
        "total_audit_events": db.query(func.count(AuditLog.id)).scalar() or 0,
    }

@router.get("/audit")
def audit(limit: int = 100, db: Session = Depends(get_db), user=Depends(get_current_user)):
    rows = db.query(AuditLog).order_by(AuditLog.timestamp.desc()).limit(limit).all()
    return [{"id":r.id,"timestamp":r.timestamp.isoformat(),"username":r.username,"action":r.action,"entity_type":r.entity_type,"entity_id":r.entity_id,"details":r.details,"is_demo":r.is_demo} for r in rows]
