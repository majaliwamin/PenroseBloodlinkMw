"""Reports and CSV export (DEMO data)."""
import csv
import io
from collections import Counter
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from .. import models as m
from ..config import AUTH_MODE
from ..database import get_db
from ..security import (
    ROLE_ADMIN, ROLE_AUDITOR, ROLE_AVIATION_OPERATOR, ROLE_BLOOD_BANK_OFFICER, ROLE_CONTROL_DIRECTOR, ROLE_DISPATCHER,
    audit, require_roles,
)
from ..utils import iso, parse_iso, utcnow

router = APIRouter(prefix="/api/reports", tags=["reports"])

REPORT_ROLES = (ROLE_CONTROL_DIRECTOR, ROLE_DISPATCHER, ROLE_BLOOD_BANK_OFFICER, ROLE_AVIATION_OPERATOR, ROLE_AUDITOR, ROLE_ADMIN)
PRODUCTS = ["PRBC", "PLATELETS", "PLASMA", "WHOLE_BLOOD"]


@router.get("/summary")
def summary(db: Session = Depends(get_db), user: m.User = Depends(require_roles(*REPORT_ROLES))):
    now = utcnow()
    units = db.query(m.BloodUnit).all()
    by_product = Counter(u.product for u in units)
    available_by_product = Counter(u.product for u in units if u.status == "AVAILABLE")
    by_status = Counter(u.status for u in units)
    expiring7 = sum(1 for u in units if u.status == "AVAILABLE" and parse_iso(u.expires_at) and (parse_iso(u.expires_at) - now) < timedelta(days=7))

    reqs = db.query(m.DeliveryRequest).all()
    req_status = Counter(r.status for r in reqs)

    missions = db.query(m.Mission).all()
    ms_status = Counter(ms.status for ms in missions)
    completed = [ms for ms in missions if ms.status == "COMPLETED" and ms.completed_at]
    durations, on_time = [], 0
    for ms in completed:
        l, c = parse_iso(ms.launched_at), parse_iso(ms.completed_at)
        if l and c:
            minutes = (c - l).total_seconds() / 60.0
            durations.append(minutes)
            if minutes <= ms.eta_min + 1:
                on_time += 1
    days = []
    for i in range(13, -1, -1):
        day = (now - timedelta(days=i)).date()
        days.append({"date": day.isoformat(), "completed": sum(1 for ms in completed if (parse_iso(ms.completed_at) or now).date() == day)})

    readings = db.query(m.CompartmentReading).all()
    comps = {c.id: c for c in db.query(m.Compartment).all()}
    connected = [r for r in readings if r.sensor_connected and r.temp_c is not None]
    in_range = [r for r in connected if r.compartment_id in comps and comps[r.compartment_id].min_c <= r.temp_c <= comps[r.compartment_id].max_c]
    compliance = round(100.0 * len(in_range) / len(connected), 1) if connected else 0.0

    aircraft = db.query(m.Aircraft).all()
    fleet = []
    for a in aircraft:
        fleet.append({
            "code": a.code, "status": a.status, "battery_pct": a.battery_pct, "cycles": a.cycles,
            "total_flight_minutes": a.total_flight_minutes, "next_maintenance_due": a.next_maintenance_due,
            "missions_completed": sum(1 for ms in completed if ms.aircraft_id == a.id),
        })

    return {
        "generated_at": iso(now), "data_label": "DEMO DATA",
        "inventory": {
            "total_units": len(units), "by_product": {p: by_product.get(p, 0) for p in PRODUCTS},
            "available_by_product": {p: available_by_product.get(p, 0) for p in PRODUCTS},
            "by_status": dict(by_status), "expiring_within_7_days": expiring7,
        },
        "requests": {"total": len(reqs), "by_status": dict(req_status)},
        "missions": {
            "total": len(missions), "by_status": dict(ms_status), "completed": len(completed),
            "avg_delivery_min": round(sum(durations) / len(durations), 1) if durations else 0.0,
            "on_time_pct": round(100.0 * on_time / len(durations), 1) if durations else 0.0, "last_14_days": days,
        },
        "cold_chain": {
            "readings_total": len(readings), "readings_connected": len(connected), "readings_in_range": len(in_range),
            "readings_without_signal": len(readings) - len(connected), "compliance_pct": compliance,
            "excursions": sum(1 for r in connected if r.compartment_id in comps and not (comps[r.compartment_id].min_c <= r.temp_c <= comps[r.compartment_id].max_c)),
        },
        "fleet": fleet,
    }


def _csv_response(filename: str, header: list[str], rows: list[list]) -> StreamingResponse:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    w.writerows(rows)
    buf.seek(0)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="{filename}"'})


@router.get("/export")
def export_report(type: str = Query("inventory"), db: Session = Depends(get_db), user: m.User = Depends(require_roles(*REPORT_ROLES))):
    now = utcnow()
    if type == "inventory":
        units = db.query(m.BloodUnit).order_by(m.BloodUnit.product, m.BloodUnit.unit_code).all()
        rows = [[u.unit_code, u.product, u.blood_group, u.volume_ml, u.status, u.location_name, u.collected_at, u.expires_at] for u in units]
        if AUTH_MODE != "public_demo":
            audit(db, user, "REPORT_EXPORTED", "report", "inventory", "Inventory CSV exported (DEMO data).")
            db.commit()
        return _csv_response("bloodlinkmw-inventory-demo.csv", ["unit_code", "product", "blood_group", "volume_ml", "status", "location", "collected_at", "expires_at"], rows)
    if type == "missions":
        ms_rows = db.query(m.Mission).order_by(m.Mission.created_at.desc()).all()
        rows = [[ms.ref, ms.status, ms.priority, ms.aircraft_id, ms.origin_id, ms.destination_id, ms.distance_km, ms.progress, ms.eta_min, ms.created_at, ms.completed_at] for ms in ms_rows]
        if AUTH_MODE != "public_demo":
            audit(db, user, "REPORT_EXPORTED", "report", "missions", "Missions CSV exported (DEMO data).")
            db.commit()
        return _csv_response("bloodlinkmw-missions-demo.csv", ["ref", "status", "priority", "aircraft", "origin", "destination", "distance_km", "progress", "eta_min", "created_at", "completed_at"], rows)
    if type == "alerts":
        alerts = db.query(m.Alert).order_by(m.Alert.at.desc()).all()
        rows = [[a.at, a.severity, a.category, a.title, a.message, a.source_ref, "read" if a.read else "unread"] for a in alerts]
        if AUTH_MODE != "public_demo":
            audit(db, user, "REPORT_EXPORTED", "report", "alerts", "Alerts CSV exported (DEMO data).")
            db.commit()
        return _csv_response("bloodlinkmw-alerts-demo.csv", ["at", "severity", "category", "title", "message", "source_ref", "state"], rows)
    if type == "audit":
        if user.role not in (ROLE_ADMIN, ROLE_AUDITOR, ROLE_CONTROL_DIRECTOR):
            raise HTTPException(status_code=403, detail="Only admin, auditor and control director can export the audit trail.")
        logs = db.query(m.AuditLog).order_by(m.AuditLog.at.desc()).limit(5000).all()
        rows = [[l.at, l.actor_name, l.role, l.action, l.entity, l.entity_id, l.detail,
                 l.previous_hash or "", l.entry_hash or ""] for l in logs]
        if AUTH_MODE != "public_demo":
            audit(db, user, "REPORT_EXPORTED", "report", "audit", "Audit CSV exported.")
            db.commit()
        return _csv_response(
            "bloodlinkmw-audit.csv",
            ["at", "actor", "role", "action", "entity", "entity_id", "detail", "previous_hash", "entry_hash"],
            rows,
        )
    raise HTTPException(status_code=422, detail="type must be inventory, missions, alerts or audit.")
