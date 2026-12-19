"""Live tracking overview: DEMO telemetry from the aircraft adapters."""
from dataclasses import asdict

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import models as m
from ..adapters.demo import DemoPayloadSecurityAdapter
from ..adapters.registry import adapter_catalogue, get_aircraft_adapter
from ..config import FLIGHT_OPS_ENABLED
from ..database import get_db
from ..safety import compartment_status
from ..security import get_current_user
from ..services.tracking import route_geometry
from ..utils import iso, utcnow

router = APIRouter(prefix="/api/tracking", tags=["tracking"])


@router.get("/overview")
def overview(db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    aircraft = db.query(m.Aircraft).order_by(m.Aircraft.code).all()
    out = []
    for a in aircraft:
        adapter = get_aircraft_adapter(a)
        info = adapter.info(a)
        sample = adapter.telemetry(a)
        security = DemoPayloadSecurityAdapter().state(a, a.payload_serial)
        ms = (
            db.query(m.Mission)
            .filter(m.Mission.aircraft_id == a.id, m.Mission.status.in_(["IN_FLIGHT", "DISPATCHED"]))
            .order_by(m.Mission.created_at.desc())
            .first()
        )
        route = route_geometry(db, ms.origin_id, ms.destination_id, ms.progress) if ms else None
        comps = db.query(m.Compartment).filter(m.Compartment.aircraft_id == a.id).order_by(m.Compartment.code).all()
        out.append({
            "id": a.id, "code": a.code, "name": a.name, "model": a.model, "manufacturer": a.manufacturer,
            "status": a.status, "battery_pct": a.battery_pct, "firmware": a.firmware, "adapter": a.adapter,
            "adapter_info": asdict(info), "telemetry": asdict(sample), "payload_security": asdict(security),
            "payload_serial": a.payload_serial, "last_seen": a.last_seen,
            "mission": {
                "id": ms.id, "ref": ms.ref, "status": ms.status, "priority": ms.priority, "progress": ms.progress,
                "eta_min": ms.eta_min, "distance_km": ms.distance_km, "origin_id": ms.origin_id,
                "origin": route["origin"]["name"] if route else ms.origin_id,
                "destination_id": ms.destination_id, "destination": route["destination"]["name"] if route else ms.destination_id,
            } if ms else None,
            "route": route,
            "compartments": [
                {"id": c.id, "code": c.code, "label": c.label, "product": c.product, "sensor_id": c.sensor_id,
                 "current_temp_c": c.current_temp_c, "min_c": c.min_c, "max_c": c.max_c, "sensor_connected": bool(c.sensor_connected),
                 "status": compartment_status(c)}
                for c in comps
            ],
        })
    active = next((x for x in out if x["mission"] and x["mission"]["status"] == "IN_FLIGHT"), None)
    return {
        "aircraft": out,
        "active_route": active["route"] if active else None,
        "active_mission": active["mission"] if active else None,
        "generated_at": iso(utcnow()),
        "flight_ops_enabled": FLIGHT_OPS_ENABLED,
        "adapters": adapter_catalogue(),
        "disclaimer": "DEMO telemetry from demo adapters. No real aircraft is connected. Real flights are disabled.",
    }
