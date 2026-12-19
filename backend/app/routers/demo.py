"""DEMO simulation controls: cold-chain sensor simulation and battery simulation.

These endpoints change DEMO records and raise DEMO alerts. They never talk to hardware.
"""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import models as m
from ..database import get_db
from ..safety import evaluate_reading
from ..security import ROLE_ADMIN, ROLE_AVIATION_OPERATOR, add_alert, audit, require_roles
from ..utils import iso, new_id, utcnow
from .coldchain import compartment_dict

router = APIRouter(prefix="/api/demo", tags=["demo"])


class ColdSimIn(BaseModel):
    compartment_id: str
    mode: str = Field(pattern=r"^(disconnect|reconnect|abnormal|normal)$")
    temp_c: float | None = Field(default=None, ge=-60, le=120)


@router.post("/simulate/coldchain")
def simulate_coldchain(body: ColdSimIn, db: Session = Depends(get_db),
                       user: m.User = Depends(require_roles(ROLE_AVIATION_OPERATOR, ROLE_ADMIN))):
    c = db.get(m.Compartment, body.compartment_id)
    if not c:
        raise HTTPException(status_code=404, detail="Compartment not found.")
    now = utcnow()
    mode = body.mode
    if mode == "disconnect":
        connected, temp = False, None
        audit(db, user, "DEMO_SENSOR_DISCONNECTED", "compartment", c.id, f"DEMO: sensor {c.sensor_id} disconnected.")
    elif mode == "reconnect":
        connected = True
        temp = body.temp_c if body.temp_c is not None else (c.current_temp_c if c.current_temp_c is not None else c.target_c)
        audit(db, user, "DEMO_SENSOR_RECONNECTED", "compartment", c.id, f"DEMO: sensor {c.sensor_id} reconnected at {temp} C.")
    elif mode == "abnormal":
        connected = True
        default = c.max_c + 4.0 if c.product == "PRBC" else c.max_c + 2.6
        temp = body.temp_c if body.temp_c is not None else round(default, 1)
        audit(db, user, "DEMO_ABNORMAL_READING", "compartment", c.id, f"DEMO: abnormal reading {temp} C injected on {c.sensor_id}.")
    else:  # normal
        connected = True
        temp = body.temp_c if body.temp_c is not None else c.target_c
        audit(db, user, "DEMO_NORMAL_READING", "compartment", c.id, f"DEMO: normal reading {temp} C injected on {c.sensor_id}.")

    result = evaluate_reading(c, temp, connected)
    db.add(m.CompartmentReading(id=new_id("rdg"), compartment_id=c.id, at=iso(now), temp_c=temp, sensor_connected=1 if connected else 0, source="demo-sim"))
    c.sensor_connected = 1 if connected else 0
    if connected and temp is not None:
        c.current_temp_c = round(temp, 1)
    c.last_reading_at = iso(now)
    alert_created = False
    if result["alert"]:
        a = result["alert"]
        alert_created = add_alert(db, a["severity"], a["category"], a["title"], a["message"], a["source_ref"])
    db.commit()
    return {"compartment": compartment_dict(db, c), "status": result["status"], "alert_created": alert_created,
            "note": "DEMO simulation. No real sensor was changed."}


class BatterySimIn(BaseModel):
    aircraft_id: str
    battery_pct: int = Field(ge=0, le=100)


@router.post("/simulate/battery")
def simulate_battery(body: BatterySimIn, db: Session = Depends(get_db),
                     user: m.User = Depends(require_roles(ROLE_AVIATION_OPERATOR, ROLE_ADMIN))):
    a = db.get(m.Aircraft, body.aircraft_id) or db.query(m.Aircraft).filter(m.Aircraft.code == body.aircraft_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Aircraft not found.")
    a.battery_pct = body.battery_pct
    a.last_seen = iso(utcnow())
    audit(db, user, "DEMO_BATTERY_SET", "aircraft", a.code, f"DEMO: battery set to {body.battery_pct}%.")
    if body.battery_pct < 30:
        add_alert(db, "warning", "aircraft", f"Battery at {body.battery_pct}% – Drone {a.code}",
                  f"Battery is below the 30% dispatch reserve. (DEMO simulation)", a.code)
    db.commit()
    return {"aircraft_id": a.id, "code": a.code, "battery_pct": a.battery_pct, "note": "DEMO simulation."}
