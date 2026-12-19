"""Delivery requests: hospitals request, blood bank / dispatcher review."""
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import models as m
from ..database import get_db
from ..security import (
    ROLE_ADMIN, ROLE_BLOOD_BANK_OFFICER, ROLE_CONTROL_DIRECTOR, ROLE_DISPATCHER, ROLE_HOSPITAL_CLINICIAN,
    add_alert, audit, get_current_user, require_roles,
)
from ..utils import iso, new_id, now_iso, parse_iso, utcnow

router = APIRouter(prefix="/api/delivery-requests", tags=["delivery-requests"])

PRODUCTS = ["PRBC", "PLATELETS", "PLASMA", "WHOLE_BLOOD"]
URGENCIES = ["ROUTINE", "URGENT", "EMERGENCY"]
CLINICAL_NOTE = (
    "Compatibility testing, patient identification and final issuing are done by the hospital blood bank / "
    "transfusion service. This application does not determine compatibility."
)


def request_dict(db: Session, r: m.DeliveryRequest) -> dict:
    h = db.get(m.Hospital, r.hospital_id)
    ms = db.query(m.Mission).filter(m.Mission.request_id == r.id).order_by(m.Mission.created_at.desc()).first()
    return {
        "id": r.id, "ref": r.ref, "hospital_id": r.hospital_id, "hospital_name": h.name if h else r.hospital_id,
        "product": r.product, "units_requested": r.units_requested, "urgency": r.urgency, "needed_by": r.needed_by,
        "status": r.status, "notes": r.notes, "requested_by": r.requested_by, "created_at": r.created_at,
        "reviewed_by": r.reviewed_by, "reviewed_at": r.reviewed_at, "review_note": r.review_note,
        "mission_ref": ms.ref if ms else None, "mission_status": ms.status if ms else None, "mission_id": ms.id if ms else None,
    }


def _visible(db: Session, user: m.User, query):
    if user.role == ROLE_HOSPITAL_CLINICIAN and user.hospital_id:
        query = query.filter(m.DeliveryRequest.hospital_id == user.hospital_id)
    return query


@router.get("")
def list_requests(status: str = "", db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    q = db.query(m.DeliveryRequest)
    if status:
        q = q.filter(m.DeliveryRequest.status == status)
    q = _visible(db, user, q)
    rows = q.order_by(m.DeliveryRequest.created_at.desc()).all()
    return {"requests": [request_dict(db, r) for r in rows], "clinical_note": CLINICAL_NOTE,
            "statuses": ["REQUESTED", "APPROVED", "REJECTED", "ASSIGNED", "DELIVERED", "CANCELLED"]}


class RequestIn(BaseModel):
    hospital_id: str | None = None
    product: str
    units_requested: int = Field(ge=1, le=20)
    urgency: str = "ROUTINE"
    needed_hours: float | None = Field(default=None, ge=0.5, le=240)
    notes: str = Field(default="", max_length=500)


class ReviewIn(BaseModel):
    decision: str  # APPROVED | REJECTED
    note: str = Field(default="", max_length=400)


def _find(db: Session, ref: str) -> m.DeliveryRequest:
    r = db.get(m.DeliveryRequest, ref) or db.query(m.DeliveryRequest).filter(m.DeliveryRequest.ref == ref).first()
    if not r:
        raise HTTPException(status_code=404, detail="Delivery request not found.")
    return r


@router.post("", status_code=201)
def create_request(body: RequestIn, db: Session = Depends(get_db),
                   user: m.User = Depends(require_roles(ROLE_HOSPITAL_CLINICIAN, ROLE_DISPATCHER, ROLE_CONTROL_DIRECTOR, ROLE_ADMIN))):
    if body.product not in PRODUCTS:
        raise HTTPException(status_code=422, detail=f"Unknown product. Allowed: {', '.join(PRODUCTS)}.")
    if body.urgency not in URGENCIES:
        raise HTTPException(status_code=422, detail=f"Urgency must be one of {', '.join(URGENCIES)}.")
    hospital_id = body.hospital_id
    if user.role == ROLE_HOSPITAL_CLINICIAN:
        if not user.hospital_id:
            raise HTTPException(status_code=403, detail="This clinician account is not linked to a hospital.")
        if hospital_id and hospital_id != user.hospital_id:
            raise HTTPException(status_code=403, detail="Clinicians can create requests only for their own hospital.")
        hospital_id = user.hospital_id
    if not hospital_id or not db.get(m.Hospital, hospital_id):
        raise HTTPException(status_code=422, detail="Select a valid hospital.")
    # Next reference number DR-####
    nums = []
    for (ref,) in db.query(m.DeliveryRequest.ref).all():
        if ref.startswith("DR-") and ref[3:].isdigit():
            nums.append(int(ref[3:]))
    ref = f"DR-{max(nums or [2050]) + 1}"
    now = utcnow()
    needed = iso(now + timedelta(hours=body.needed_hours or 12.0))
    r = m.DeliveryRequest(
        id=new_id("req"), ref=ref, hospital_id=hospital_id, product=body.product, units_requested=body.units_requested,
        urgency=body.urgency, needed_by=needed, status="REQUESTED", notes=body.notes,
        requested_by=user.display_name, created_at=iso(now),
    )
    db.add(r)
    h = db.get(m.Hospital, hospital_id)
    add_alert(db, "info", "request", f"New delivery request from {h.name if h else hospital_id}",
              f"{ref}: {body.units_requested} unit(s) {body.product}, {body.urgency.lower()} urgency. Awaiting review.", ref)
    audit(db, user, "REQUEST_CREATED", "delivery_request", ref, f"{body.units_requested} x {body.product} for {hospital_id} ({body.urgency}).")
    db.commit()
    return request_dict(db, r)


@router.post("/{ref}/review")
def review_request(ref: str, body: ReviewIn, db: Session = Depends(get_db),
                   user: m.User = Depends(require_roles(ROLE_BLOOD_BANK_OFFICER, ROLE_DISPATCHER, ROLE_CONTROL_DIRECTOR, ROLE_ADMIN))):
    r = db.query(m.DeliveryRequest).filter(
        (m.DeliveryRequest.id == ref) | (m.DeliveryRequest.ref == ref)
    ).with_for_update().first()
    if not r:
        raise HTTPException(status_code=404, detail="Delivery request not found.")
    if r.status != "REQUESTED":
        raise HTTPException(status_code=409, detail=f"Only REQUESTED deliveries can be reviewed (current: {r.status}).")
    decision = body.decision.upper()
    if decision not in ("APPROVED", "REJECTED"):
        raise HTTPException(status_code=422, detail="Decision must be APPROVED or REJECTED.")
    if decision == "REJECTED" and not body.note.strip():
        raise HTTPException(status_code=422, detail="A reason is required to reject a request.")
    r.status = decision
    r.reviewed_by = user.display_name
    r.reviewed_at = now_iso()
    r.review_note = body.note
    add_alert(db, "info" if decision == "APPROVED" else "warning", "request",
              f"Request {r.ref} {decision.lower()}", f"{r.reviewed_by}: {body.note or 'No note.'} (DEMO data)", r.ref)
    audit(db, user, "REQUEST_REVIEWED", "delivery_request", r.ref, f"{decision}. {body.note}".strip())
    db.commit()
    return request_dict(db, r)


@router.post("/{ref}/cancel")
def cancel_request(ref: str, db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    r = db.query(m.DeliveryRequest).filter(
        (m.DeliveryRequest.id == ref) | (m.DeliveryRequest.ref == ref)
    ).with_for_update().first()
    if not r:
        raise HTTPException(status_code=404, detail="Delivery request not found.")
    allowed = {ROLE_DISPATCHER, ROLE_CONTROL_DIRECTOR, ROLE_ADMIN}
    if user.role == ROLE_HOSPITAL_CLINICIAN:
        if r.hospital_id != user.hospital_id:
            raise HTTPException(status_code=403, detail="Clinicians can cancel only their own hospital's requests.")
    elif user.role not in allowed:
        raise HTTPException(status_code=403, detail=f"Permission denied: role '{user.role}' cannot cancel requests.")
    if r.status not in ("REQUESTED", "APPROVED"):
        raise HTTPException(status_code=409, detail=f"Request in status {r.status} cannot be cancelled.")
    r.status = "CANCELLED"
    audit(db, user, "REQUEST_CANCELLED", "delivery_request", r.ref, "Cancelled.")
    db.commit()
    return request_dict(db, r)
