from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import datetime, timedelta
from ..database import get_db
from ..deps import get_current_user
from ..models.entities import BloodUnit, DeliveryRequest, Mission, ColdChainCompartment, Aircraft

router = APIRouter(prefix="/api/ai", tags=["ai-intelligence"])

# IMPORTANT: Advisory only. No autonomous release/dispatch/compatibility/safety override.

@router.get("/insights")
def insights(db: Session = Depends(get_db), user=Depends(get_current_user)):
    # Demand/shortage heuristics (demo, transparent)
    inventory = {}
    for p in ["PRBC","PLATELETS","PLASMA","WHOLE_BLOOD"]:
        inventory[p] = db.query(func.count(BloodUnit.id)).filter(BloodUnit.product_type==p, BloodUnit.status=="available").scalar() or 0
    pending = db.query(DeliveryRequest).filter(DeliveryRequest.status=="pending").all()
    pending_by_product = {}
    for r in pending:
        pending_by_product[r.product_type] = pending_by_product.get(r.product_type, 0) + r.quantity_units

    shortage = []
    for p, avail in inventory.items():
        demand = pending_by_product.get(p, 0)
        threshold = 6 if p in ("PRBC","PLASMA") else 4
        risk = "high" if avail <= demand or avail < threshold else ("medium" if avail < threshold + 3 else "low")
        shortage.append({
            "product_type": p,
            "available_units": avail,
            "pending_demand_units": demand,
            "risk": risk,
            "recommendation": (f"Advisory: consider replenishment/staging for {p}; pending demand {demand}, available {avail}." if risk!="low" else f"Advisory: {p} stock within demo threshold."),
        })

    # Expiry risk (demo: units expiring within 7 days)
    soon = datetime.utcnow() + timedelta(days=7)
    expiring = db.query(BloodUnit).filter(BloodUnit.status=="available", BloodUnit.expires_at != None, BloodUnit.expires_at <= soon).all()
    expiry = [{
        "unit_code": u.unit_code, "product_type": u.product_type, "expires_at": u.expires_at.isoformat() if u.expires_at else None,
        "recommendation": "Advisory: prioritize for compatible near-term use per transfusion policy; do not auto-allocate."
    } for u in expiring]

    # Cold-chain anomalies
    comps = db.query(ColdChainCompartment).all()
    anomalies = []
    for c in comps:
        if c.status in ("breach","sensor_disconnected","warning"):
            anomalies.append({
                "compartment": c.name, "aircraft_registration": c.aircraft.registration if c.aircraft else None,
                "sensor_id": c.sensor_id, "status": c.status, "current_temp_c": c.current_temp_c,
                "recommendation": "Advisory: quarantine affected payload and perform manual temperature/product integrity check per SOP. Do not release automatically."
            })

    # Delivery optimization suggestion (simple demo heuristic)
    active = db.query(Mission).filter(Mission.status=="in_progress").count()
    avail_aircraft = db.query(Aircraft).filter(Aircraft.status=="available").count()
    optimization = [{
        "title": "Dispatch sequencing (advisory)",
        "detail": f"{len(pending)} pending request(s), {active} mission(s) in progress, {avail_aircraft} aircraft available. Prioritize emergency requests; batch same-destination non-urgent loads only if cold-chain and payload limits permit.",
        "confidence": "demo-heuristic"
    }]

    # Maintenance prediction (demo)
    maint = []
    for a in db.query(Aircraft).all():
        risk = "medium" if a.battery_percent < 40 or a.status == "maintenance" else "low"
        maint.append({
            "aircraft_registration": a.registration,
            "battery_percent": a.battery_percent,
            "status": a.status,
            "maintenance_risk": risk,
            "recommendation": "Advisory: schedule maintenance inspection before next mission window." if risk!="low" else "Advisory: no maintenance flag from demo heuristic."
        })

    return {
        "is_demo": True,
        "advisory_only": True,
        "notice": "AI outputs are advisory decision-support only. They MUST NOT autonomously authorise blood release, determine compatibility, or override aviation safety controls.",
        "demand_forecast": shortage,
        "expiry_risk": expiry,
        "cold_chain_anomalies": anomalies,
        "delivery_optimization": optimization,
        "maintenance_prediction": maint,
        "generated_at": datetime.utcnow().isoformat(),
    }
