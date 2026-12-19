"""Hospital registration and directory."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import models as m
from ..database import get_db
from ..security import (
    ROLE_ADMIN, ROLE_CONTROL_DIRECTOR, ROLE_DISPATCHER, audit, get_current_user, require_roles,
)
from ..utils import new_id, now_iso

router = APIRouter(prefix="/api/hospitals", tags=["hospitals"])


def hospital_dict(h: m.Hospital) -> dict:
    return {
        "id": h.id, "code": h.code, "name": h.name, "district": h.district, "level": h.level,
        "contact_name": h.contact_name, "phone": h.phone, "email": h.email, "lat": h.lat, "lng": h.lng,
        "map_x": h.map_x, "map_y": h.map_y, "has_cold_storage": bool(h.has_cold_storage),
        "cold_storage_note": h.cold_storage_note, "services": h.services, "connected": bool(h.connected),
        "registered_at": h.registered_at,
    }


@router.get("")
def list_hospitals(db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    rows = db.query(m.Hospital).order_by(m.Hospital.name).all()
    reqs = db.query(m.DeliveryRequest).all()
    missions = db.query(m.Mission).all()
    out = []
    for h in rows:
        d = hospital_dict(h)
        d["open_requests"] = sum(1 for r in reqs if r.hospital_id == h.id and r.status in ("REQUESTED", "APPROVED", "ASSIGNED"))
        d["delivered_missions"] = sum(1 for ms in missions if ms.destination_id == h.id and ms.status == "COMPLETED")
        out.append(d)
    return {"hospitals": out, "total": len(out), "connected": sum(1 for h in rows if h.connected)}


class HospitalIn(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    district: str = Field(default="", max_length=80)
    level: str = Field(default="District hospital", max_length=80)
    contact_name: str = Field(default="", max_length=80)
    phone: str = Field(default="", max_length=40)
    email: str = Field(default="", max_length=120)
    services: str = Field(default="", max_length=300)
    has_cold_storage: bool = False
    cold_storage_note: str = Field(default="", max_length=300)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)


class HospitalPatch(BaseModel):
    name: str | None = Field(default=None, min_length=3, max_length=120)
    district: str | None = None
    level: str | None = None
    contact_name: str | None = None
    phone: str | None = None
    email: str | None = None
    services: str | None = None
    has_cold_storage: bool | None = None
    cold_storage_note: str | None = None
    connected: bool | None = None
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)


@router.post("", status_code=201)
def register_hospital(body: HospitalIn, db: Session = Depends(get_db),
                      user: m.User = Depends(require_roles(ROLE_CONTROL_DIRECTOR, ROLE_DISPATCHER, ROLE_ADMIN))):
    count = db.query(m.Hospital).count()
    base = "".join(w[0] for w in body.name.replace("-", " ").split() if w)[:4].upper() or "HOSP"
    code = f"HOSP-{base}{count + 1}"
    while db.query(m.Hospital).filter(m.Hospital.code == code).first():
        code += "X"
    idx = count + 1
    h = m.Hospital(
        id=new_id("hosp"), code=code, name=body.name, district=body.district, level=body.level,
        contact_name=body.contact_name, phone=body.phone, email=body.email,
        lat=body.lat if body.lat is not None else -15.80, lng=body.lng if body.lng is not None else 35.02,
        map_x=round(0.25 + (idx % 5) * 0.13, 2), map_y=round(0.25 + (idx % 4) * 0.15, 2),
        has_cold_storage=1 if body.has_cold_storage else 0, cold_storage_note=body.cold_storage_note,
        services=body.services, connected=1, registered_at=now_iso(),
    )
    db.add(h)
    audit(db, user, "HOSPITAL_REGISTERED", "hospital", h.code, f"{body.name} registered (DEMO record; partnership not real).")
    db.commit()
    d = hospital_dict(h)
    d["open_requests"], d["delivered_missions"] = 0, 0
    return d


@router.patch("/{hospital_id}")
def update_hospital(hospital_id: str, body: HospitalPatch, db: Session = Depends(get_db),
                    user: m.User = Depends(require_roles(ROLE_CONTROL_DIRECTOR, ROLE_DISPATCHER, ROLE_ADMIN))):
    h = db.get(m.Hospital, hospital_id)
    if not h:
        raise HTTPException(status_code=404, detail="Hospital not found.")
    data = body.model_dump(exclude_unset=True)
    changed = []
    for key, value in data.items():
        if value is None:
            continue
        if key in ("has_cold_storage", "connected"):
            value = 1 if value else 0
        setattr(h, key, value)
        changed.append(key)
    audit(db, user, "HOSPITAL_UPDATED", "hospital", h.code, f"Changed: {', '.join(changed) or 'nothing'}.")
    db.commit()
    return hospital_dict(h)
