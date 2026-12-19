"""Missions: planning from approved requests, payload manifest, approvals and DEMO flight simulation.

Real flight commands are blocked. POST /api/missions/{ref}/launch always returns 423
(REAL_FLIGHT_OPS_DISABLED). The /simulate endpoint is a clearly labelled DEMO simulation that
changes records in this database only; it does not send anything to an aircraft.
"""
import math
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import models as m
from ..adapters.base import FlightCommandBlockedError
from ..adapters.registry import command_gate
from ..database import get_db
from ..safety import REAL_FLIGHT_DISABLED_MESSAGE, require_flight_ops_enabled
from ..security import (
    ROLE_ADMIN, ROLE_AVIATION_OPERATOR, ROLE_BLOOD_BANK_OFFICER, ROLE_CONTROL_DIRECTOR, ROLE_DISPATCHER,
    ROLE_HOSPITAL_CLINICIAN, add_alert, audit, get_current_user, require_roles,
)
from ..services.tracking import route_geometry
from ..sites import get_site, get_site_name
from ..utils import iso, new_id, now_iso, parse_iso, utcnow

router = APIRouter(prefix="/api/missions", tags=["missions"])

ACTIVE_STATUSES = ("PLANNED", "APPROVED", "DISPATCHED", "IN_FLIGHT")
EDITABLE_STATUSES = ("PLANNED", "APPROVED")


def _haversine_km(lat1, lng1, lat2, lng2) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def estimate_route(db: Session, origin_id: str, destination_id: str) -> tuple[float, int]:
    o = get_site(db, origin_id)
    d = get_site(db, destination_id)
    if not o or not d:
        return 8.0, 14
    straight = _haversine_km(o["lat"], o["lng"], d["lat"], d["lng"])
    km = round(max(3.0, straight * 1.35), 1)
    eta = max(8, int(round(km / 26.0 * 60)))
    return km, eta


def _find_mission(db: Session, ref: str) -> m.Mission:
    ms = db.get(m.Mission, ref) or db.query(m.Mission).filter(m.Mission.ref == ref).first()
    if not ms:
        raise HTTPException(status_code=404, detail="Mission not found.")
    return ms


def mission_dict(db: Session, ms: m.Mission, detail: bool = False) -> dict:
    craft = db.get(m.Aircraft, ms.aircraft_id) if ms.aircraft_id else None
    req = db.get(m.DeliveryRequest, ms.request_id) if ms.request_id else None
    payload = db.query(m.MissionUnit).filter(m.MissionUnit.mission_id == ms.id).all()
    out = {
        "id": ms.id, "ref": ms.ref, "request_ref": req.ref if req else None, "request_id": ms.request_id,
        "aircraft_id": ms.aircraft_id, "aircraft_code": craft.code if craft else ms.aircraft_id,
        "origin_id": ms.origin_id, "origin": get_site_name(db, ms.origin_id),
        "destination_id": ms.destination_id, "destination": get_site_name(db, ms.destination_id),
        "status": ms.status, "priority": ms.priority, "distance_km": ms.distance_km, "eta_min": ms.eta_min,
        "progress": ms.progress, "created_at": ms.created_at, "approved_by": ms.approved_by,
        "dispatched_at": ms.dispatched_at, "launched_at": ms.launched_at, "completed_at": ms.completed_at,
        "is_demo": bool(ms.is_demo), "notes": ms.notes, "payload_count": len(payload),
        "real_launch_enabled": False,
    }
    if detail:
        req_row = req
        out["request"] = {
            "ref": req_row.ref, "product": req_row.product, "units_requested": req_row.units_requested,
            "urgency": req_row.urgency, "status": req_row.status, "notes": req_row.notes, "hospital_id": req_row.hospital_id,
        } if req_row else None
        units = []
        for link in payload:
            u = db.get(m.BloodUnit, link.unit_id)
            if not u:
                continue
            units.append({
                "unit_id": u.id, "unit_code": u.unit_code, "product": u.product, "blood_group": u.blood_group,
                "volume_ml": u.volume_ml, "expires_at": u.expires_at, "status": u.status, "compartment_code": link.compartment_code,
            })
        out["payload"] = units
        evs = db.query(m.MissionEvent).filter(m.MissionEvent.mission_id == ms.id).order_by(m.MissionEvent.at.asc()).all()
        out["events"] = [{"id": e.id, "at": e.at, "event_type": e.event_type, "note": e.note, "actor": e.actor} for e in evs]
        out["route"] = route_geometry(db, ms.origin_id, ms.destination_id, ms.progress)
        comps = db.query(m.Compartment).filter(m.Compartment.aircraft_id == ms.aircraft_id).all() if ms.aircraft_id else []
        out["compartments"] = [{"id": c.id, "code": c.code, "label": c.label, "product": c.product, "sensor_id": c.sensor_id} for c in comps]
    return out


def _event(db: Session, ms: m.Mission, etype: str, note: str, actor: str) -> None:
    db.add(m.MissionEvent(id=new_id("mev"), mission_id=ms.id, at=now_iso(), event_type=etype, note=note, actor=actor))


@router.get("")
def list_missions(status: str = "", db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    q = db.query(m.Mission)
    if status:
        q = q.filter(m.Mission.status == status)
    rows = q.order_by(m.Mission.created_at.desc()).all()
    if user.role == ROLE_HOSPITAL_CLINICIAN and user.hospital_id:
        allowed_req = {r.id for r in db.query(m.DeliveryRequest).filter(m.DeliveryRequest.hospital_id == user.hospital_id).all()}
        rows = [ms for ms in rows if ms.request_id in allowed_req or ms.destination_id == user.hospital_id]
    return {"missions": [mission_dict(db, ms) for ms in rows],
            "statuses": ["PLANNED", "APPROVED", "DISPATCHED", "IN_FLIGHT", "COMPLETED", "CANCELLED"]}


@router.get("/{ref}")
def get_mission(ref: str, db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    ms = _find_mission(db, ref)
    if user.role == ROLE_HOSPITAL_CLINICIAN and user.hospital_id:
        req = db.get(m.DeliveryRequest, ms.request_id) if ms.request_id else None
        if ms.destination_id != user.hospital_id and (not req or req.hospital_id != user.hospital_id):
            raise HTTPException(status_code=403, detail="Clinicians can view only missions for their own hospital.")
    return mission_dict(db, ms, detail=True)


class MissionIn(BaseModel):
    request_ref: str
    aircraft_id: str
    notes: str = Field(default="", max_length=400)


class ManifestItem(BaseModel):
    unit_ref: str
    compartment_code: str


class ManifestIn(BaseModel):
    units: list[ManifestItem]


class SimulateIn(BaseModel):
    step: str  # launch | in_flight | delivered


class AdvisoryIn(BaseModel):
    message: str = Field(min_length=3, max_length=400)


@router.post("", status_code=201)
def create_mission(body: MissionIn, db: Session = Depends(get_db),
                   user: m.User = Depends(require_roles(ROLE_DISPATCHER, ROLE_CONTROL_DIRECTOR, ROLE_ADMIN))):
    r = db.query(m.DeliveryRequest).filter(
        (m.DeliveryRequest.id == body.request_ref) | (m.DeliveryRequest.ref == body.request_ref)
    ).with_for_update().first()
    if not r:
        raise HTTPException(status_code=404, detail="Delivery request not found.")
    if r.status != "APPROVED":
        raise HTTPException(status_code=409, detail=f"Only APPROVED requests can be assigned to a mission (current: {r.status}).")
    aircraft = db.query(m.Aircraft).filter(
        (m.Aircraft.id == body.aircraft_id) | (m.Aircraft.code == body.aircraft_id)
    ).with_for_update().first()
    if not aircraft:
        raise HTTPException(status_code=404, detail="Aircraft not found.")
    if aircraft.status not in ("STANDBY", "CHARGING"):
        raise HTTPException(status_code=409, detail=f"Aircraft {aircraft.code} is not available (status: {aircraft.status}).")
    if aircraft.battery_pct < 30:
        raise HTTPException(status_code=409, detail=f"Aircraft {aircraft.code} battery is {aircraft.battery_pct}%, below the 30% dispatch reserve. Charge first.")
    assigned = db.query(m.Mission).filter(
        m.Mission.aircraft_id == aircraft.id,
        m.Mission.status.in_(ACTIVE_STATUSES),
    ).first()
    if assigned:
        raise HTTPException(status_code=409, detail=f"Aircraft {aircraft.code} is already assigned to active mission {assigned.ref}.")
    origin_id = "BANK-BT"
    km, eta = estimate_route(db, origin_id, r.hospital_id)
    nums = []
    for (ref,) in db.query(m.Mission.ref).all():
        if ref.startswith("PB-") and ref[3:].isdigit():
            nums.append(int(ref[3:]))
    ref = f"PB-{max(nums or [100]) + 1}"
    now = utcnow()
    ms = m.Mission(
        id=new_id("msn"), ref=ref, request_id=r.id, aircraft_id=aircraft.id, origin_id=origin_id,
        destination_id=r.hospital_id, status="PLANNED", priority=r.urgency, distance_km=km, eta_min=eta,
        progress=0.0, created_at=iso(now), is_demo=1, notes=body.notes,
    )
    db.add(ms)
    db.flush()
    _event(db, ms, "CREATED", f"Created from request {r.ref} with aircraft {aircraft.code}.", user.display_name)
    r.status = "ASSIGNED"
    audit(db, user, "MISSION_CREATED", "mission", ref, f"Request {r.ref} -> aircraft {aircraft.code}, {km} km, ETA {eta} min (demo).")
    add_alert(db, "info", "mission", f"Mission {ref} planned", f"Request {r.ref} assigned to aircraft {aircraft.code}. Awaiting approval. (DEMO data)", ref)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="The request or aircraft was assigned concurrently. Refresh and retry with current availability.",
        ) from exc
    return mission_dict(db, ms, detail=True)


@router.post("/{ref}/manifest")
def set_manifest(ref: str, body: ManifestIn, db: Session = Depends(get_db),
                 user: m.User = Depends(require_roles(ROLE_BLOOD_BANK_OFFICER, ROLE_ADMIN))):
    ms = db.query(m.Mission).filter(
        (m.Mission.ref == ref) | (m.Mission.id == ref)
    ).with_for_update().first()
    if not ms:
        raise HTTPException(status_code=404, detail="Mission not found.")
    if ms.status not in EDITABLE_STATUSES:
        raise HTTPException(status_code=409, detail=f"The manifest can be changed only while the mission is {', '.join(EDITABLE_STATUSES)} (current: {ms.status}).")
    if not body.units:
        raise HTTPException(status_code=422, detail="The manifest needs at least one unit.")
    aircraft = db.get(m.Aircraft, ms.aircraft_id) if ms.aircraft_id else None
    if not aircraft:
        raise HTTPException(status_code=409, detail="Assign an aircraft before setting the manifest.")
    comps = {c.code: c for c in db.query(m.Compartment).filter(m.Compartment.aircraft_id == aircraft.id).all()}
    now = utcnow()
    seen_units = set()
    chosen = []
    req = db.get(m.DeliveryRequest, ms.request_id) if ms.request_id else None
    if not req:
        raise HTTPException(status_code=409, detail="A valid linked delivery request is required before setting the manifest.")
    for item in sorted(body.units, key=lambda unit: unit.unit_ref):
        u = db.query(m.BloodUnit).filter(
            (m.BloodUnit.id == item.unit_ref) | (m.BloodUnit.unit_code == item.unit_ref)
        ).with_for_update().first()
        if not u:
            raise HTTPException(status_code=404, detail=f"Unit {item.unit_ref} not found.")
        if u.id in seen_units:
            raise HTTPException(status_code=422, detail=f"Unit {u.unit_code} is listed twice.")
        seen_units.add(u.id)
        if u.status != "AVAILABLE":
            raise HTTPException(status_code=409, detail=f"Unit {u.unit_code} is not AVAILABLE (status: {u.status}).")
        if u.release_status != "RELEASED":
            raise HTTPException(status_code=409, detail=f"Unit {u.unit_code} has no recorded blood-bank release. Complete screening, quality control and authorised release before adding it to a manifest.")
        if u.product != req.product:
            raise HTTPException(status_code=409, detail=f"Unit {u.unit_code} ({u.product}) does not match the requested product ({req.product}).")
        exp = parse_iso(u.expires_at)
        if exp and exp <= now:
            raise HTTPException(status_code=409, detail=f"Unit {u.unit_code} is expired and cannot be loaded.")
        comp = comps.get(item.compartment_code)
        if not comp:
            raise HTTPException(status_code=422, detail=f"Compartment {item.compartment_code} does not exist on aircraft {aircraft.code}.")
        if comp.product != u.product:
            raise HTTPException(status_code=409, detail=f"Unit {u.unit_code} ({u.product}) must go into the {comp.product} compartment, not {comp.code} ({comp.product}).")
        chosen.append((u, comp.code))
    if len(chosen) != req.units_requested:
        raise HTTPException(status_code=409, detail=f"The manifest must contain exactly {req.units_requested} unit(s) requested.")
    # release previous reservations
    for link in db.query(m.MissionUnit).filter(m.MissionUnit.mission_id == ms.id).all():
        old = db.get(m.BloodUnit, link.unit_id)
        if old and old.status == "RESERVED":
            old.status = "AVAILABLE"
            db.add(m.UnitEvent(id=new_id("uev"), unit_id=old.id, at=iso(now), event_type="RESERVATION_RELEASED", actor=user.display_name,
                               location=old.location_name, note=f"Reservation for mission {ms.ref} released by manifest change."))
        db.delete(link)
    db.flush()
    for u, code in chosen:
        db.add(m.MissionUnit(mission_id=ms.id, unit_id=u.id, compartment_code=code))
        u.status = "RESERVED"
        db.add(m.UnitEvent(id=new_id("uev"), unit_id=u.id, at=iso(now), event_type="RESERVED", actor=user.display_name,
                           location=u.location_name, note=f"Reserved for mission {ms.ref}, compartment {code}. Release authority: transfusion officer."))
    desc = ", ".join(f"{sum(1 for _, c in chosen if c == code)} in {code}" for code in sorted({c for _, c in chosen}))
    _event(db, ms, "MANIFEST_SET", f"Manifest set: {len(chosen)} unit(s) ({desc}). Issued by {user.display_name}.", user.display_name)
    audit(db, user, "MISSION_MANIFEST_SET", "mission", ms.ref, f"{len(chosen)} unit(s): {', '.join(u.unit_code for u, _ in chosen)}.")
    db.commit()
    return mission_dict(db, ms, detail=True)


@router.post("/{ref}/approve")
def approve_mission(ref: str, db: Session = Depends(get_db), user: m.User = Depends(require_roles(ROLE_CONTROL_DIRECTOR, ROLE_ADMIN))):
    ms = db.query(m.Mission).filter((m.Mission.ref == ref) | (m.Mission.id == ref)).with_for_update().first()
    if not ms:
        raise HTTPException(status_code=404, detail="Mission not found.")
    if ms.status != "PLANNED":
        raise HTTPException(status_code=409, detail=f"Only PLANNED missions can be approved (current: {ms.status}).")
    ms.status = "APPROVED"
    ms.approved_by = user.display_name
    _event(db, ms, "APPROVED", f"Approved by {user.display_name}.", user.display_name)
    audit(db, user, "MISSION_APPROVED", "mission", ms.ref, "Mission approved (demo).")
    db.commit()
    return mission_dict(db, ms, detail=True)


@router.post("/{ref}/dispatch")
def dispatch_mission(ref: str, db: Session = Depends(get_db), user: m.User = Depends(require_roles(ROLE_AVIATION_OPERATOR, ROLE_ADMIN))):
    ms = db.query(m.Mission).filter((m.Mission.ref == ref) | (m.Mission.id == ref)).with_for_update().first()
    if not ms:
        raise HTTPException(status_code=404, detail="Mission not found.")
    if ms.status != "APPROVED":
        raise HTTPException(status_code=409, detail=f"Only APPROVED missions can be dispatched (current: {ms.status}).")
    payload = db.query(m.MissionUnit).filter(m.MissionUnit.mission_id == ms.id).count()
    if payload == 0:
        raise HTTPException(status_code=409, detail="The mission has no payload manifest. The transfusion officer must issue the units first.")
    ms.status = "DISPATCHED"
    ms.dispatched_at = now_iso()
    _event(db, ms, "DISPATCHED", f"Dispatch checks complete. Aircraft {ms.aircraft_id} prepared. Real launch is disabled.", user.display_name)
    audit(db, user, "MISSION_DISPATCHED", "mission", ms.ref, "Mission dispatched to the demo launch pad (no real flight).")
    db.commit()
    return mission_dict(db, ms, detail=True)


@router.post("/{ref}/launch")
def launch_mission(ref: str, db: Session = Depends(get_db), user: m.User = Depends(require_roles(ROLE_AVIATION_OPERATOR, ROLE_ADMIN))):
    """Real launch endpoint. Always blocked: flight operations are disabled in this release."""
    ms = _find_mission(db, ref)
    try:
        command_gate().execute(ms.aircraft_id or ms.ref, "LAUNCH", {"mission": ms.ref})
    except FlightCommandBlockedError as exc:
        audit(db, user, "FLIGHT_COMMAND_BLOCKED", "mission", ms.ref, f"LAUNCH attempted and blocked: {exc}")
        db.commit()
        raise HTTPException(status_code=423, detail={"code": "REAL_FLIGHT_OPS_DISABLED", "message": REAL_FLIGHT_DISABLED_MESSAGE})
    require_flight_ops_enabled()


@router.post("/{ref}/simulate")
def simulate_mission(ref: str, body: SimulateIn, db: Session = Depends(get_db),
                     user: m.User = Depends(require_roles(ROLE_AVIATION_OPERATOR, ROLE_ADMIN))):
    """DEMO simulation only. Changes records in this database. Never sends a command to an aircraft."""
    ms = db.query(m.Mission).filter((m.Mission.ref == ref) | (m.Mission.id == ref)).with_for_update().first()
    if not ms:
        raise HTTPException(status_code=404, detail="Mission not found.")
    step = body.step.lower()
    craft = db.get(m.Aircraft, ms.aircraft_id) if ms.aircraft_id else None
    now = utcnow()
    links = db.query(m.MissionUnit).filter(m.MissionUnit.mission_id == ms.id).all()

    if step == "launch":
        if ms.status != "DISPATCHED":
            raise HTTPException(status_code=409, detail=f"Demo launch needs a DISPATCHED mission (current: {ms.status}).")
        if not links:
            raise HTTPException(status_code=409, detail="The mission has no payload manifest.")
        if not craft or craft.battery_pct < 30:
            raise HTTPException(status_code=409, detail="Aircraft battery is below the 30% dispatch reserve.")
        ms.status = "IN_FLIGHT"
        ms.launched_at = iso(now)
        ms.progress = max(0.3, ms.progress)
        craft.status = "IN_FLIGHT"
        craft.battery_pct = max(0, craft.battery_pct - 12)
        craft.altitude_m, craft.speed_kmh, craft.heading_deg = 82, 46, 52
        craft.last_seen = iso(now)
        geo = route_geometry(db, ms.origin_id, ms.destination_id, ms.progress)
        if geo:
            craft.lat, craft.lng = geo["drone"]["lat"], geo["drone"]["lng"]
        for link in links:
            u = db.get(m.BloodUnit, link.unit_id)
            if u and u.status == "RESERVED":
                u.status = "IN_TRANSIT"
                u.location_type, u.location_id, u.location_name = "AIRCRAFT", craft.code, f"Drone #{craft.code} (in flight)"
                db.add(m.UnitEvent(id=new_id("uev"), unit_id=u.id, at=iso(now), event_type="LOADED_ON_AIRCRAFT", actor=user.display_name,
                                   location=f"Drone #{craft.code}", note=f"Loaded into compartment {link.compartment_code} for mission {ms.ref} (demo)."))
        _event(db, ms, "DEMO_LAUNCHED", f"DEMO flight simulation started on {craft.code}. No real flight command was sent.", user.display_name)
        audit(db, user, "DEMO_MISSION_LAUNCHED", "mission", ms.ref, f"DEMO simulation launch on {craft.code}.")
        add_alert(db, "info", "mission", f"Demo flight started – mission {ms.ref}", f"Aircraft {craft.code} is now IN_FLIGHT in the DEMO simulation. Not a real flight.", ms.ref)
        db.commit()
        return mission_dict(db, ms, detail=True)

    if step == "in_flight":
        if ms.status != "IN_FLIGHT":
            raise HTTPException(status_code=409, detail="Demo progress needs an IN_FLIGHT mission.")
        ms.progress = min(0.95, round(ms.progress + 0.25, 2))
        geo = route_geometry(db, ms.origin_id, ms.destination_id, ms.progress)
        if geo and craft:
            craft.lat, craft.lng = geo["drone"]["lat"], geo["drone"]["lng"]
            craft.last_seen = iso(now)
        _event(db, ms, "DEMO_PROGRESS", f"DEMO progress advanced to {round(ms.progress * 100)}%.", user.display_name)
        audit(db, user, "DEMO_MISSION_PROGRESS", "mission", ms.ref, f"Demo progress {round(ms.progress * 100)}%.")
        db.commit()
        return mission_dict(db, ms, detail=True)

    if step == "delivered":
        if ms.status != "IN_FLIGHT":
            raise HTTPException(status_code=409, detail="Demo delivery needs an IN_FLIGHT mission.")
        ms.status = "COMPLETED"
        ms.progress = 1.0
        ms.completed_at = iso(now)
        dest = get_site(db, ms.destination_id)
        dest_name = dest["name"] if dest else ms.destination_id
        if craft:
            craft.status = "CHARGING"
            craft.altitude_m, craft.speed_kmh, craft.heading_deg = 0, 0, 0
            craft.battery_pct = max(5, craft.battery_pct - 8)
            craft.last_seen = iso(now)
            if dest:
                craft.lat, craft.lng = dest["lat"], dest["lng"]
        for link in links:
            u = db.get(m.BloodUnit, link.unit_id)
            if u and u.status == "IN_TRANSIT":
                u.status = "DELIVERED"
                u.location_type, u.location_id, u.location_name = "HOSPITAL", ms.destination_id, dest_name
                db.add(m.UnitEvent(id=new_id("uev"), unit_id=u.id, at=iso(now), event_type="DELIVERED", actor=user.display_name,
                                   location=dest_name, note=f"Delivery confirmed for mission {ms.ref} (demo)."))
                db.add(m.UnitEvent(id=new_id("uev"), unit_id=u.id, at=iso(now), event_type="STORED_AT_HOSPITAL", actor=user.display_name,
                                   location=dest_name, note="Stored in the receiving hospital blood bank (demo)."))
        req = db.get(m.DeliveryRequest, ms.request_id) if ms.request_id else None
        if req:
            req.status = "DELIVERED"
        _event(db, ms, "COMPLETED", f"Delivered to {dest_name} and confirmed in the demo record.", user.display_name)
        audit(db, user, "DEMO_MISSION_DELIVERED", "mission", ms.ref, f"Demo delivery confirmed at {dest_name}.")
        add_alert(db, "success", "mission", f"Mission {ms.ref.replace('-', '')} completed successfully",
                  f"Delivery to {dest_name} confirmed in the demo record.", ms.ref)
        db.commit()
        return mission_dict(db, ms, detail=True)

    raise HTTPException(status_code=422, detail="step must be launch, in_flight or delivered.")


@router.post("/{ref}/cancel")
def cancel_mission(ref: str, db: Session = Depends(get_db),
                   user: m.User = Depends(require_roles(ROLE_DISPATCHER, ROLE_CONTROL_DIRECTOR, ROLE_ADMIN))):
    ms = db.query(m.Mission).filter((m.Mission.ref == ref) | (m.Mission.id == ref)).with_for_update().first()
    if not ms:
        raise HTTPException(status_code=404, detail="Mission not found.")
    if ms.status not in ("PLANNED", "APPROVED", "DISPATCHED"):
        raise HTTPException(status_code=409, detail=f"A mission in status {ms.status} cannot be cancelled here.")
    now = utcnow()
    for link in db.query(m.MissionUnit).filter(m.MissionUnit.mission_id == ms.id).all():
        u = db.get(m.BloodUnit, link.unit_id)
        if u and u.status == "RESERVED":
            u.status = "AVAILABLE"
            db.add(m.UnitEvent(id=new_id("uev"), unit_id=u.id, at=iso(now), event_type="RESERVATION_RELEASED", actor=user.display_name,
                               location=u.location_name, note=f"Mission {ms.ref} cancelled. Unit returned to available stock."))
        db.delete(link)
    if ms.request_id:
        req = db.get(m.DeliveryRequest, ms.request_id)
        if req and req.status == "ASSIGNED":
            req.status = "APPROVED"
    ms.status = "CANCELLED"
    _event(db, ms, "CANCELLED", f"Cancelled by {user.display_name}. Reserved units returned to stock.", user.display_name)
    audit(db, user, "MISSION_CANCELLED", "mission", ms.ref, "Mission cancelled; reserved units released.")
    db.commit()
    return mission_dict(db, ms, detail=True)


@router.post("/{ref}/advisory")
def mission_advisory(ref: str, body: AdvisoryIn, db: Session = Depends(get_db), user: m.User = Depends(get_current_user)):
    """Record a supervisory advisory for the human pilot. It is never sent to an aircraft."""
    ms = _find_mission(db, ref)
    _event(db, ms, "ADVISORY", f"Supervisor advisory (recorded only, NOT sent to aircraft): {body.message}", user.display_name)
    audit(db, user, "SUPERVISOR_ADVISORY_RECORDED", "mission", ms.ref, body.message)
    db.commit()
    return {"recorded": True, "sent_to_aircraft": False, "note": "Advisory recorded for the pilot. It was not sent to any aircraft."}
