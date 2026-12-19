"""Dashboard aggregate endpoint. Every number is computed from the DEMO database."""
from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import models as m
from ..config import FLIGHT_OPS_ENABLED, REAL_BLOOD_TRANSPORT_ENABLED
from ..database import get_db
from ..safety import compartment_status
from ..security import get_current_user
from ..services.tracking import route_geometry
from ..sites import get_site_name, get_site_short
from ..utils import iso, parse_iso, utcnow
from .alerts import alert_dict

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])

PRODUCTS = ["PRBC", "PLATELETS", "PLASMA", "WHOLE_BLOOD"]
PRODUCT_LABELS = {"PRBC": "Packed Red Cells (PRBC)", "PLATELETS": "Platelets", "PLASMA": "Plasma", "WHOLE_BLOOD": "Whole Blood"}
BANK_ID = "BANK-BT"


def time_label(iso_text: str, now) -> str:
    dt = parse_iso(iso_text)
    if not dt:
        return ""
    if dt.date() == now.date():
        return dt.strftime("%H:%M")
    if dt.date() == (now - timedelta(days=1)).date():
        return "Yesterday"
    return dt.strftime("%d %b %H:%M")


@router.get("")
def dashboard(db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    now = utcnow()
    units = db.query(m.BloodUnit).all()
    today = now.date()
    yesterday = today - timedelta(days=1)

    def exp_ok(u):
        e = parse_iso(u.expires_at)
        return bool(e and e > now)

    available = [u for u in units if u.status == "AVAILABLE" and exp_ok(u)]
    bank_available = [u for u in available if u.location_type == "BANK" and u.location_id == BANK_ID]
    bank_recent = [u for u in bank_available if (parse_iso(u.created_at) or now) >= now - timedelta(hours=24)]

    # ---- product table (network-wide available stock, reference order) ----
    inventory_table = []
    for p in PRODUCTS:
        items = [u for u in available if u.product == p]
        critical_expiry = any((parse_iso(u.expires_at) - now).total_seconds() < 86400 for u in items if parse_iso(u.expires_at))
        if len(items) == 0:
            status = "Out"
        elif len(items) < 2 or critical_expiry:
            status = "Watch"
        else:
            status = "Good"
        inventory_table.append({"product": p, "label": PRODUCT_LABELS[p], "available": len(items), "status": status})

    # ---- missions ----
    missions = db.query(m.Mission).order_by(m.Mission.ref.desc()).all()
    completed = [ms for ms in missions if ms.status == "COMPLETED" and ms.completed_at]
    completed_today = [ms for ms in completed if (parse_iso(ms.completed_at) or now).date() == today]
    completed_yesterday = [ms for ms in completed if (parse_iso(ms.completed_at) or now).date() == yesterday]
    active_missions = [ms for ms in missions if ms.status in ("IN_FLIGHT", "DISPATCHED")]
    aircraft = db.query(m.Aircraft).order_by(m.Aircraft.code).all()

    recent_missions = []
    for ms in sorted([x for x in missions if x.status == "COMPLETED"], key=lambda x: x.ref, reverse=True)[:4]:
        recent_missions.append({
            "id": ms.id, "ref": ms.ref, "origin": get_site_name(db, ms.origin_id), "destination": get_site_name(db, ms.destination_id),
            "origin_short": get_site_short(db, ms.origin_id), "destination_short": get_site_short(db, ms.destination_id),
            "status": ms.status, "completed_at": ms.completed_at, "time_label": time_label(ms.completed_at, now),
        })

    # ---- active mission + map ----
    active = next((ms for ms in active_missions if ms.status == "IN_FLIGHT"), active_missions[0] if active_missions else None)
    active_mission = None
    if active:
        geo = route_geometry(db, active.origin_id, active.destination_id, active.progress)
        craft = next((a for a in aircraft if a.id == active.aircraft_id), None)
        active_mission = {
            "id": active.id, "ref": active.ref, "status": active.status, "progress": active.progress,
            "eta_min": active.eta_min, "distance_km": active.distance_km, "priority": active.priority,
            "aircraft_code": craft.code if craft else active.aircraft_id,
            "aircraft_name": craft.name if craft else active.aircraft_id,
            "battery_pct": craft.battery_pct if craft else None,
            "route": geo,
        }

    # ---- cold chain (aircraft in flight first) ----
    comps = db.query(m.Compartment).all()
    craft_by_id = {a.id: a for a in aircraft}
    comps.sort(key=lambda c: (0 if craft_by_id.get(c.aircraft_id) and craft_by_id[c.aircraft_id].status == "IN_FLIGHT" else 1, c.aircraft_id, c.code))
    cold = []
    for c in comps[:2]:
        readings = sorted(db.query(m.CompartmentReading).filter(m.CompartmentReading.compartment_id == c.id).all(), key=lambda r: r.at)
        st = compartment_status(c)
        cold.append({
            "id": c.id, "label": c.label, "product": c.product, "aircraft_id": c.aircraft_id,
            "aircraft_code": craft_by_id[c.aircraft_id].code if c.aircraft_id in craft_by_id else c.aircraft_id,
            "sensor_id": c.sensor_id, "sensor_connected": bool(c.sensor_connected), "current_temp_c": c.current_temp_c,
            "min_c": c.min_c, "max_c": c.max_c, "status": st, "within_range": st == "NORMAL",
            "last_reading_at": c.last_reading_at,
            "readings": [{"at": r.at, "temp_c": r.temp_c, "connected": bool(r.sensor_connected), "source": r.source} for r in readings[-8:]],
        })
    all_normal = all(x["status"] == "NORMAL" for x in cold)
    cold_chain = {"overall": "All Normal" if all_normal else "Attention needed", "all_normal": all_normal, "compartments": cold}

    # ---- alerts ----
    alerts = [alert_dict(a) for a in db.query(m.Alert).order_by(m.Alert.at.desc()).limit(4).all()]

    hospitals = db.query(m.Hospital).all()
    return {
        "generated_at": iso(now),
        "data_label": "DEMO DATA",
        "kpis": {
            "inventory": {"value": len(bank_available), "delta": len(bank_recent), "unit": "Units",
                          "note": "at the central blood bank, ready for dispatch"},
            "active_missions": {"value": len(active_missions), "of": len(aircraft), "note": f"of {len(aircraft)} drones"},
            "completed_today": {"value": len(completed_today), "delta": len(completed_today) - len(completed_yesterday),
                                "note": "vs yesterday"},
            "partner_hospitals": {"value": len(hospitals), "connected": sum(1 for h in hospitals if h.connected),
                                  "note": "All connected" if all(h.connected for h in hospitals) else "Some offline"},
        },
        "inventory_table": inventory_table,
        "recent_missions": recent_missions,
        "active_mission": active_mission,
        "cold_chain": cold_chain,
        "alerts": alerts,
        "flags": {"demo_mode": True, "flight_ops_enabled": FLIGHT_OPS_ENABLED, "real_blood_transport_enabled": REAL_BLOOD_TRANSPORT_ENABLED},
    }
