"""AI Intelligence router. Advisory outputs only: no endpoint changes operational data."""
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import models as m
from ..ai.engine import generate_insights
from ..database import get_db
from ..security import ROLE_ADMIN, ROLE_CONTROL_DIRECTOR, ROLE_DISPATCHER, audit, get_current_user, require_roles
from ..utils import new_id, now_iso

router = APIRouter(prefix="/api/ai", tags=["ai"])


@router.get("/insights")
def insights(db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    result = generate_insights(db)
    acks = db.query(m.AiAcknowledgement).order_by(m.AiAcknowledgement.at.desc()).all()
    acked = {a.insight_key: {"at": a.at, "actor": a.actor, "note": a.note} for a in acks}
    for item in result["insights"]:
        item["acknowledged"] = acked.get(item["key"])
    result["capabilities"] = [
        "Blood demand forecasting", "Inventory shortage prediction", "Expiry risk detection",
        "Delivery optimisation", "Cold-chain anomaly detection", "Aircraft maintenance prediction", "Operational analytics",
    ]
    result["limits"] = [
        "Never authorises blood release or unit issue.",
        "Never determines blood compatibility or patient matching.",
        "Never approves, dispatches or launches a mission.",
        "Never changes inventory, missions, aircraft or sensor records.",
    ]
    return result


class AckIn(BaseModel):
    insight_key: str = Field(min_length=3, max_length=120)
    note: str = Field(default="", max_length=300)


@router.post("/acknowledge")
def acknowledge(body: AckIn, db: Session = Depends(get_db),
                user: m.User = Depends(require_roles(ROLE_CONTROL_DIRECTOR, ROLE_DISPATCHER, ROLE_ADMIN))):
    """Records that a human has read an advisory. This does not change any operational record."""
    db.add(m.AiAcknowledgement(id=new_id("ack"), insight_key=body.insight_key, at=now_iso(), actor=user.display_name, note=body.note))
    audit(db, user, "AI_ADVISORY_ACKNOWLEDGED", "ai_insight", body.insight_key, body.note or "Acknowledged. No operational action taken by AI.")
    db.commit()
    return {"acknowledged": True, "insight_key": body.insight_key, "note": "Acknowledgement recorded. The AI took no action."}


@router.get("/acknowledgements")
def acknowledgements(db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    rows = db.query(m.AiAcknowledgement).order_by(m.AiAcknowledgement.at.desc()).limit(50).all()
    return {"acknowledgements": [{"id": a.id, "insight_key": a.insight_key, "at": a.at, "actor": a.actor, "note": a.note} for a in rows]}
