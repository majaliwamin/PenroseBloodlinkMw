"""Blood unit inventory and traceability."""
import re
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import models as m
from ..database import get_db
from ..safety import REAL_TRANSPORT_DISABLED_MESSAGE
from ..security import (
    ROLE_ADMIN, ROLE_BLOOD_BANK_OFFICER, ROLE_HOSPITAL_CLINICIAN, add_alert, audit, get_current_user, require_roles,
)
from ..utils import iso, new_id, now_iso, parse_iso, utcnow

router = APIRouter(prefix="/api/inventory", tags=["inventory"])

PRODUCTS = ["PRBC", "PLATELETS", "PLASMA", "WHOLE_BLOOD"]
PRODUCT_LABELS = {"PRBC": "Packed Red Cells (PRBC)", "PLATELETS": "Platelets", "PLASMA": "Plasma", "WHOLE_BLOOD": "Whole Blood"}
PRODUCT_PREFIX = {"PRBC": "PRBC", "PLATELETS": "PLT", "PLASMA": "PLS", "WHOLE_BLOOD": "WB"}
PRODUCT_SHELF_DAYS = {"PRBC": 35, "PLATELETS": 5, "PLASMA": 365, "WHOLE_BLOOD": 35}
PRODUCT_VOLUME = {"PRBC": 300, "PLATELETS": 250, "PLASMA": 220, "WHOLE_BLOOD": 450}
GROUP_RE = re.compile(r"^(A|B|AB|O)[+-]$")

# Allowed status changes. IN_TRANSIT, TRANSFUSED and DISCARDED units are locked.
TRANSITIONS = {
    "AVAILABLE": {"QUARANTINE", "DISCARDED", "EXPIRED"},
    "QUARANTINE": {"AVAILABLE", "DISCARDED"},
    "EXPIRED": {"DISCARDED"},
    "RESERVED": {"AVAILABLE"},
    "IN_TRANSIT": set(),
    "DELIVERED": {"TRANSFUSED", "DISCARDED"},
    "TRANSFUSED": set(),
    "DISCARDED": set(),
}
STATUSES = ["AVAILABLE", "RESERVED", "IN_TRANSIT", "QUARANTINE", "EXPIRED", "DELIVERED", "TRANSFUSED", "DISCARDED"]


def _visible_to_user(user: m.User, unit: m.BloodUnit) -> bool:
    """Apply the same unit-level visibility policy to lists and individual records."""
    if user.role != ROLE_HOSPITAL_CLINICIAN:
        return True
    if not user.hospital_id:
        return False
    return unit.location_id in {user.hospital_id, "BANK-BT", "PB001", "PB002"}


def unit_dict(u: m.BloodUnit) -> dict:
    return {
        "id": u.id, "unit_code": u.unit_code, "product": u.product, "product_label": PRODUCT_LABELS.get(u.product, u.product),
        "blood_group": u.blood_group, "volume_ml": u.volume_ml, "collected_at": u.collected_at, "expires_at": u.expires_at,
        "status": u.status, "location_type": u.location_type, "location_id": u.location_id, "location_name": u.location_name,
        "created_at": u.created_at, "note": u.note, "donation_id": u.donation_id, "component_id": u.component_id,
        "screening_status": u.screening_status, "quality_control_status": u.quality_control_status,
        "release_status": u.release_status, "released_by": u.released_by, "released_at": u.released_at,
        "quarantine_reason": u.quarantine_reason, "final_disposition": u.final_disposition,
    }


class UnitIn(BaseModel):
    product: str
    blood_group: str
    volume_ml: int | None = Field(default=None, ge=50, le=1000)
    days_to_expiry: float | None = Field(default=None, ge=0.5, le=400)
    location_type: str = "BANK"
    location_id: str = "BANK-BT"
    note: str = ""


class StatusIn(BaseModel):
    status: str
    reason: str = Field(default="", max_length=300)


class QualityIn(BaseModel):
    screening_status: str = Field(pattern="^(PENDING|PASS|FAIL|NOT_APPLICABLE)$")
    quality_control_status: str = Field(pattern="^(PENDING|PASS|FAIL|NOT_APPLICABLE)$")
    donation_id: str = Field(default="", max_length=120)
    component_id: str = Field(default="", max_length=120)
    collection_site_id: str = Field(default="", max_length=120)
    collection_method: str = Field(default="", max_length=120)
    processing_details: str = Field(default="", max_length=1000)


@router.get("")
def list_units(search: str = "", product: str = "", status: str = "", location_type: str = "",
               db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    rows = db.query(m.BloodUnit).order_by(m.BloodUnit.product, m.BloodUnit.unit_code).all()
    now = utcnow()

    def matches(u):
        if product and u.product != product:
            return False
        if status and u.status != status:
            return False
        if location_type and u.location_type != location_type:
            return False
        if search:
            s = search.lower()
            if not (s in u.unit_code.lower() or s in u.blood_group.lower() or s in u.location_name.lower() or s in u.product.lower()):
                return False
        return True

    filtered = [u for u in rows if matches(u)]
    filtered = [u for u in filtered if _visible_to_user(user, u)]
    avail = [u for u in rows if u.status == "AVAILABLE" and u.release_status == "RELEASED"
             and (parse_iso(u.expires_at) or now) > now]
    summary = {
        "available_network": len(avail),
        "available_bank": sum(1 for u in avail if u.location_type == "BANK" and u.location_id == "BANK-BT"),
        "in_transit": sum(1 for u in rows if u.status == "IN_TRANSIT"),
        "by_product": {p: sum(1 for u in avail if u.product == p) for p in PRODUCTS},
        "by_status": {s: sum(1 for u in rows if u.status == s) for s in STATUSES},
        "total": len(rows),
    }
    return {"units": [unit_dict(u) for u in filtered], "summary": summary, "filters": {"products": PRODUCTS, "statuses": STATUSES}}


@router.post("", status_code=201)
def register_unit(body: UnitIn, db: Session = Depends(get_db), user: m.User = Depends(require_roles(ROLE_BLOOD_BANK_OFFICER, ROLE_ADMIN))):
    if body.product not in PRODUCTS:
        raise HTTPException(status_code=422, detail=f"Unknown product. Allowed: {', '.join(PRODUCTS)}.")
    if not GROUP_RE.match(body.blood_group):
        raise HTTPException(status_code=422, detail="Blood group must be one of A+, A-, B+, B-, AB+, AB-, O+, O-.")
    now = utcnow()
    count = db.query(m.BloodUnit).filter(m.BloodUnit.product == body.product).count()
    seq = count + 1
    code = f"{PRODUCT_PREFIX[body.product]}-{now:%y%m}-{seq:03d}"
    while db.query(m.BloodUnit).filter(m.BloodUnit.unit_code == code).first():
        seq += 1
        code = f"{PRODUCT_PREFIX[body.product]}-{now:%y%m}-{seq:03d}"
    shelf = PRODUCT_SHELF_DAYS[body.product]
    days = body.days_to_expiry if body.days_to_expiry is not None else {"PRBC": 28.0, "PLATELETS": 4.0, "PLASMA": 300.0, "WHOLE_BLOOD": 24.0}[body.product]
    exp = now + timedelta(days=days)
    collected = exp - timedelta(days=shelf)
    loc_name = body.location_id
    if body.location_type == "BANK":
        loc_name = "Blood Bank (Blantyre)" if body.location_id == "BANK-BT" else "MUST Teaching Hospital Blood Bank"
    elif body.location_type == "HOSPITAL":
        h = db.get(m.Hospital, body.location_id)
        if not h:
            raise HTTPException(status_code=422, detail="Hospital location not found.")
        loc_name = h.name
    else:
        raise HTTPException(status_code=422, detail="New units can only be registered to the bank or a hospital.")
    u = m.BloodUnit(
        id=new_id("unit"), unit_code=code, product=body.product, blood_group=body.blood_group,
        volume_ml=body.volume_ml or PRODUCT_VOLUME[body.product], collected_at=iso(collected), expires_at=iso(exp),
        status="AVAILABLE", location_type=body.location_type, location_id=body.location_id, location_name=loc_name,
        created_at=iso(now), note=body.note or "Registered in DEMO inventory.",
    )
    db.add(u)
    db.add(m.UnitEvent(id=new_id("uev"), unit_id=u.id, at=iso(now), event_type="REGISTERED", actor=user.display_name,
                       location=loc_name, note="Unit registered (DEMO data)."))
    audit(db, user, "UNIT_REGISTERED", "blood_unit", u.unit_code, f"{body.product} {body.blood_group} registered at {loc_name}.")
    db.commit()
    return unit_dict(u)


def _find_unit(db: Session, ref: str) -> m.BloodUnit:
    u = db.get(m.BloodUnit, ref) or db.query(m.BloodUnit).filter(m.BloodUnit.unit_code == ref).first()
    if not u:
        raise HTTPException(status_code=404, detail="Blood unit not found.")
    return u


@router.get("/{ref}")
def unit_detail(ref: str, db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    u = _find_unit(db, ref)
    if not _visible_to_user(user, u):
        # Return 404 rather than confirming that another hospital's unit exists.
        raise HTTPException(status_code=404, detail="Blood unit not found.")
    events = db.query(m.UnitEvent).filter(m.UnitEvent.unit_id == u.id).order_by(m.UnitEvent.at.asc()).all()
    mu = db.query(m.MissionUnit).filter(m.MissionUnit.unit_id == u.id).all()
    missions = []
    for link in mu:
        ms = db.get(m.Mission, link.mission_id)
        if ms:
            missions.append({"ref": ms.ref, "status": ms.status, "compartment_code": link.compartment_code, "completed_at": ms.completed_at})
    return {
        "unit": unit_dict(u),
        "events": [{"id": e.id, "at": e.at, "event_type": e.event_type, "actor": e.actor, "location": e.location, "note": e.note} for e in events],
        "missions": missions,
    }


@router.post("/{ref}/status")
def change_status(ref: str, body: StatusIn, db: Session = Depends(get_db),
                  user: m.User = Depends(require_roles(ROLE_BLOOD_BANK_OFFICER, ROLE_ADMIN))):
    u = db.query(m.BloodUnit).filter((m.BloodUnit.id == ref) | (m.BloodUnit.unit_code == ref)).with_for_update().first()
    if not u:
        raise HTTPException(status_code=404, detail="Blood unit not found.")
    target = body.status.upper()
    allowed = TRANSITIONS.get(u.status, set())
    if target not in allowed:
        raise HTTPException(status_code=409, detail=f"Cannot change status from {u.status} to {target}.")
    now = utcnow()
    exp = parse_iso(u.expires_at)
    if target == "AVAILABLE" and exp and exp <= now:
        raise HTTPException(status_code=409, detail="An expired unit cannot be returned to available stock.")
    if target == "EXPIRED" and (not exp or exp > now):
        raise HTTPException(status_code=409, detail="Unit is not past its expiry date.")
    previous = u.status
    u.status = target
    if previous == "RESERVED" and target == "AVAILABLE":
        for link in db.query(m.MissionUnit).filter(m.MissionUnit.unit_id == u.id).all():
            db.delete(link)
    elif target == "DISCARDED":
        u.note = (u.note + " " if u.note else "") + f"Discarded: {body.reason or 'no reason recorded'} (DEMO)."
    db.add(m.UnitEvent(id=new_id("uev"), unit_id=u.id, at=iso(now), event_type=f"STATUS_{target}", actor=user.display_name,
                       location=u.location_name, note=body.reason or f"Status changed from {previous} to {target}."))
    audit(db, user, "UNIT_STATUS_CHANGED", "blood_unit", u.unit_code, f"{previous} -> {target}. {body.reason}".strip())
    if target == "QUARANTINE":
        add_alert(db, "warning", "inventory", f"Unit quarantined – {u.unit_code}",
                  f"{u.product} {u.blood_group} at {u.location_name}. Reason: {body.reason or 'not stated'}. (DEMO data)", u.unit_code)
    db.commit()
    return unit_dict(u)



@router.patch("/{ref}/quality")
def update_unit_quality(ref: str, body: QualityIn, db: Session = Depends(get_db),
                        user: m.User = Depends(require_roles(ROLE_BLOOD_BANK_OFFICER, ROLE_ADMIN))):
    unit = db.query(m.BloodUnit).filter(
        (m.BloodUnit.id == ref) | (m.BloodUnit.unit_code == ref)
    ).with_for_update().first()
    if not unit:
        raise HTTPException(status_code=404, detail="Blood unit not found.")
    if unit.status in {"IN_TRANSIT", "DELIVERED", "TRANSFUSED", "DISCARDED"}:
        raise HTTPException(status_code=409, detail="Quality metadata is locked after dispatch or final disposition.")
    if unit.release_status == "RELEASED":
        raise HTTPException(status_code=409, detail="Released-unit quality metadata is immutable; quarantine and initiate a controlled review.")
    unit.screening_status = body.screening_status
    unit.quality_control_status = body.quality_control_status
    unit.donation_id = body.donation_id
    unit.component_id = body.component_id
    unit.collection_site_id = body.collection_site_id
    unit.collection_method = body.collection_method
    unit.processing_details = body.processing_details
    unit.release_status = "NOT_RELEASED"
    audit(db, user, "UNIT_QUALITY_RECORDED", "blood_unit", unit.unit_code,
          f"Screening={unit.screening_status}; QC={unit.quality_control_status}.")
    db.commit()
    return unit_dict(unit)


@router.post("/{ref}/release")
def release_unit(ref: str, db: Session = Depends(get_db),
                 user: m.User = Depends(require_roles(ROLE_BLOOD_BANK_OFFICER, ROLE_ADMIN))):
    unit = db.query(m.BloodUnit).filter(
        (m.BloodUnit.id == ref) | (m.BloodUnit.unit_code == ref)
    ).with_for_update().first()
    if not unit:
        raise HTTPException(status_code=404, detail="Blood unit not found.")
    if unit.status != "AVAILABLE":
        raise HTTPException(status_code=409, detail="Only an AVAILABLE unit can be considered for blood-bank release.")
    if unit.screening_status != "PASS" or unit.quality_control_status not in {"PASS", "NOT_APPLICABLE"}:
        raise HTTPException(status_code=409, detail="Blood-bank release requires recorded PASS screening and PASS or NOT_APPLICABLE quality-control results.")
    expiry = parse_iso(unit.expires_at)
    if not expiry or expiry <= utcnow():
        raise HTTPException(status_code=409, detail="Expired or invalid-expiry units cannot be released.")
    unit.release_status = "RELEASED"
    unit.released_by = user.display_name
    unit.released_at = now_iso()
    db.add(m.UnitEvent(id=new_id("uev"), unit_id=unit.id, at=unit.released_at,
                       event_type="BLOOD_BANK_RELEASED", actor=user.display_name,
                       location=unit.location_name, note="Blood-bank release recorded. Compatibility and bedside transfusion checks remain separate."))
    audit(db, user, "UNIT_RELEASED", "blood_unit", unit.unit_code,
          "Screening and quality-control release prerequisites recorded; clinical compatibility remains separate.")
    db.commit()
    return unit_dict(unit)
