from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Alert, User
from ..security import audit, get_current_user
from ..utils import now_iso

router = APIRouter(prefix="/api/alerts", tags=["alerts"])


def alert_dict(a: Alert) -> dict:
    return {
        "id": a.id, "at": a.at, "severity": a.severity, "category": a.category, "title": a.title,
        "message": a.message, "source_ref": a.source_ref, "read": bool(a.read),
        "acknowledged_by": a.acknowledged_by, "acknowledged_at": a.acknowledged_at,
    }


@router.get("")
def list_alerts(limit: int = 50, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.query(Alert).order_by(Alert.at.desc()).limit(max(1, min(limit, 200))).all()
    return {"alerts": [alert_dict(a) for a in rows], "unread": db.query(Alert).filter(Alert.read == 0).count()}


@router.get("/unread-count")
def unread_count(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return {"unread": db.query(Alert).filter(Alert.read == 0).count()}


@router.post("/read-all")
def read_all(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.query(Alert).filter(Alert.read == 0).all()
    for a in rows:
        a.read = 1
        a.acknowledged_by = user.display_name
        a.acknowledged_at = now_iso()
    audit(db, user, "ALERTS_READ_ALL", "alert", "", f"{len(rows)} alert(s) marked read.")
    db.commit()
    return {"updated": len(rows)}


@router.post("/{alert_id}/read")
def mark_read(alert_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    a = db.get(Alert, alert_id)
    if not a:
        raise HTTPException(status_code=404, detail="Alert not found.")
    a.read = 1
    a.acknowledged_by = user.display_name
    a.acknowledged_at = now_iso()
    db.commit()
    return alert_dict(a)
