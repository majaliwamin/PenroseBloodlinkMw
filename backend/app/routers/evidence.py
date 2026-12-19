"""Operational evidence APIs: custody records, device registry and non-authorising readiness assessments.

These records document evidence; they do not certify clinical suitability or aircraft airworthiness.
A software assessment can never authorise a real flight or blood-product release.
"""
import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import models as m
from ..database import get_db
from ..security import (
    ROLE_ADMIN, ROLE_AVIATION_OPERATOR, ROLE_BLOOD_BANK_OFFICER, ROLE_DISPATCHER,
    ROLE_HOSPITAL_CLINICIAN, audit, get_current_user, require_roles,
)
from ..utils import new_id, now_iso, parse_iso

router = APIRouter(prefix="/api/evidence", tags=["operational evidence"])

OPERATORS = (ROLE_ADMIN, ROLE_AVIATION_OPERATOR, ROLE_BLOOD_BANK_OFFICER, ROLE_DISPATCHER)
ALL_EVIDENCE_ROLES = (*OPERATORS, ROLE_HOSPITAL_CLINICIAN)


def _find_unit(db: Session, ref: str) -> m.BloodUnit:
    row = db.query(m.BloodUnit).filter((m.BloodUnit.id == ref) | (m.BloodUnit.unit_code == ref)).first()
    if not row:
        raise HTTPException(status_code=404, detail="Blood unit not found.")
    return row


def _find_mission(db: Session, ref: str) -> m.Mission:
    row = db.query(m.Mission).filter((m.Mission.id == ref) | (m.Mission.ref == ref)).first()
    if not row:
        raise HTTPException(status_code=404, detail="Mission not found.")
    return row


class CustodyEventIn(BaseModel):
    unit_ref: str = Field(min_length=2, max_length=100)
    mission_ref: str = Field(default="", max_length=100)
    event_type: str = Field(min_length=3, max_length=40)
    facility_id: str = Field(default="", max_length=100)
    seal_id: str = Field(default="", max_length=100)
    occurred_at: str = ""
    evidence: dict = Field(default_factory=dict)
    note: str = Field(default="", max_length=1000)


@router.post("/custody", status_code=201)
def record_custody(body: CustodyEventIn, db: Session = Depends(get_db),
                   user: m.User = Depends(require_roles(*ALL_EVIDENCE_ROLES))):
    unit = _find_unit(db, body.unit_ref)
    mission = _find_mission(db, body.mission_ref) if body.mission_ref else None
    if user.role == ROLE_HOSPITAL_CLINICIAN:
        if not user.hospital_id or unit.location_id not in {user.hospital_id, "BANK-BT", "PB001", "PB002"}:
            raise HTTPException(status_code=404, detail="Blood unit not found.")
        if mission and mission.destination_id != user.hospital_id:
            raise HTTPException(status_code=404, detail="Mission not found.")
    allowed = {"PACKED", "SEALED", "RELEASED_TO_COURIER", "HANDOVER_AT_DESTINATION",
               "SEAL_VERIFIED", "TEMPERATURE_REVIEWED", "RECEIVED", "REJECTED_AT_RECEIPT"}
    event_type = body.event_type.upper()
    if event_type not in allowed:
        raise HTTPException(status_code=422, detail=f"event_type must be one of: {', '.join(sorted(allowed))}.")
    occurred_at = body.occurred_at or now_iso()
    if not parse_iso(occurred_at):
        raise HTTPException(status_code=422, detail="occurred_at must be an ISO-8601 timestamp.")
    row = m.CustodyEvent(
        id=new_id("cus"), unit_id=unit.id, mission_id=mission.id if mission else "",
        event_type=event_type, actor_id=user.id, actor_name=user.display_name,
        facility_id=body.facility_id, seal_id=body.seal_id,
        evidence_json=json.dumps(body.evidence, separators=(",", ":"), sort_keys=True),
        occurred_at=occurred_at, recorded_at=now_iso(), note=body.note,
    )
    db.add(row)
    audit(db, user, "CUSTODY_EVENT_RECORDED", "blood_unit", unit.unit_code,
          f"{event_type}; mission={mission.ref if mission else 'none'}; facility={body.facility_id}; seal={body.seal_id}")
    db.commit()
    return {"id": row.id, "unit_ref": unit.unit_code, "mission_ref": mission.ref if mission else None,
            "event_type": row.event_type, "actor": row.actor_name, "facility_id": row.facility_id,
            "seal_id": row.seal_id, "occurred_at": row.occurred_at, "recorded_at": row.recorded_at,
            "evidence": body.evidence, "note": row.note}


@router.get("/custody/{unit_ref}")
def get_custody(unit_ref: str, db: Session = Depends(get_db),
                user: m.User = Depends(require_roles(*ALL_EVIDENCE_ROLES))):
    unit = _find_unit(db, unit_ref)
    if user.role == ROLE_HOSPITAL_CLINICIAN and (
        not user.hospital_id or unit.location_id not in {user.hospital_id, "BANK-BT", "PB001", "PB002"}
    ):
        raise HTTPException(status_code=404, detail="Blood unit not found.")
    rows = db.query(m.CustodyEvent).filter(m.CustodyEvent.unit_id == unit.id).order_by(
        m.CustodyEvent.occurred_at.asc(), m.CustodyEvent.recorded_at.asc()
    ).all()
    return {"unit_ref": unit.unit_code, "events": [
        {"id": x.id, "mission_id": x.mission_id, "event_type": x.event_type, "actor": x.actor_name,
         "facility_id": x.facility_id, "seal_id": x.seal_id, "occurred_at": x.occurred_at,
         "recorded_at": x.recorded_at, "evidence": json.loads(x.evidence_json or "{}"), "note": x.note}
        for x in rows
    ]}


class DeviceIn(BaseModel):
    device_type: str = Field(min_length=2, max_length=40)
    manufacturer: str = Field(default="", max_length=120)
    model: str = Field(default="", max_length=120)
    serial_number: str = Field(min_length=2, max_length=120)
    firmware: str = Field(default="", max_length=120)
    owner_ref: str = Field(default="", max_length=120)
    adapter_name: str = Field(default="", max_length=120)
    data_source: str = "SIMULATED"


@router.post("/devices", status_code=201)
def register_device(body: DeviceIn, db: Session = Depends(get_db),
                    user: m.User = Depends(require_roles(ROLE_ADMIN, ROLE_AVIATION_OPERATOR, ROLE_BLOOD_BANK_OFFICER))):
    source = body.data_source.upper()
    if source not in {"SIMULATED", "HARDWARE"}:
        raise HTTPException(status_code=422, detail="data_source must be SIMULATED or HARDWARE.")
    if source == "HARDWARE":
        raise HTTPException(status_code=423, detail="Physical device onboarding requires an authenticated device credential and commissioning evidence; metadata registration alone cannot activate hardware.")
    if db.query(m.HardwareDevice).filter(m.HardwareDevice.serial_number == body.serial_number).first():
        raise HTTPException(status_code=409, detail="A device with this serial number is already registered.")
    row = m.HardwareDevice(
        id=new_id("dev"), device_type=body.device_type.upper(), manufacturer=body.manufacturer,
        model=body.model, serial_number=body.serial_number, firmware=body.firmware,
        owner_ref=body.owner_ref, adapter_name=body.adapter_name, connection_status="NOT_CONNECTED",
        data_source="SIMULATED", last_seen_at="", fault_json="{}", created_at=now_iso(),
    )
    db.add(row)
    audit(db, user, "DEVICE_REGISTERED", "hardware_device", row.id,
          f"{row.device_type} {row.serial_number}; simulated metadata only.")
    db.commit()
    return {"id": row.id, "device_type": row.device_type, "serial_number": row.serial_number,
            "data_source": row.data_source, "connection_status": row.connection_status,
            "physical_integration": False}


@router.get("/devices")
def list_devices(db: Session = Depends(get_db),
                 _user: m.User = Depends(require_roles(ROLE_ADMIN, ROLE_AVIATION_OPERATOR, ROLE_BLOOD_BANK_OFFICER, ROLE_DISPATCHER, ROLE_HOSPITAL_CLINICIAN))):
    rows = db.query(m.HardwareDevice).order_by(m.HardwareDevice.created_at.desc()).all()
    return {"devices": [{"id": x.id, "device_type": x.device_type, "manufacturer": x.manufacturer,
                         "model": x.model, "serial_number": x.serial_number, "firmware": x.firmware,
                         "owner_ref": x.owner_ref, "adapter_name": x.adapter_name,
                         "connection_status": x.connection_status, "data_source": x.data_source,
                         "last_seen_at": x.last_seen_at, "last_sequence": x.last_sequence,
                         "fault": json.loads(x.fault_json or "{}")} for x in rows]}


def _check(name: str, status: str, reason: str, evidence=None) -> dict:
    return {"name": name, "status": status, "reason": reason, "evidence": evidence or {}}


def _mission_readiness(db: Session, mission: m.Mission) -> list[dict]:
    checks: list[dict] = []
    aircraft = db.get(m.Aircraft, mission.aircraft_id) if mission.aircraft_id else None
    checks.append(_check("aircraft_assigned", "PASS" if aircraft else "FAIL" if not mission.aircraft_id else "NOT_VERIFIED",
                         "Aircraft record linked." if aircraft else "No aircraft is assigned."))
    if not aircraft:
        checks.extend([
            _check("aircraft_registration", "NOT_VERIFIED", "No aircraft record is available."),
            _check("aircraft_approval", "NOT_VERIFIED", "No approval evidence is available."),
            _check("aircraft_maintenance", "NOT_VERIFIED", "No maintenance evidence is available."),
            _check("battery_reserve", "NOT_VERIFIED", "No aircraft battery data is available."),
            _check("payload_limits", "NOT_VERIFIED", "No aircraft payload limits are recorded."),
        ])
    else:
        checks.append(_check("aircraft_registration", "PASS" if aircraft.registration_number else "NOT_VERIFIED",
                             "Registration number recorded." if aircraft.registration_number else "Registration evidence is missing."))
        checks.append(_check("aircraft_approval", "PASS" if aircraft.approval_status == "VERIFIED" else "NOT_VERIFIED",
                             f"Approval status is {aircraft.approval_status}; documentary approval must be checked independently."))
        checks.append(_check("aircraft_maintenance", "PASS" if aircraft.maintenance_status == "SERVICEABLE" else "NOT_VERIFIED",
                             f"Maintenance status is {aircraft.maintenance_status}."))
        checks.append(_check("battery_reserve", "PASS" if aircraft.battery_pct >= 30 else "FAIL",
                             f"Recorded battery is {aircraft.battery_pct}%; existing software reserve is 30%."))
        checks.append(_check("battery_health", "PASS" if aircraft.battery_health_pct is not None and aircraft.battery_health_pct >= 0 else "NOT_VERIFIED",
                             "Battery health value recorded; engineering acceptance limits remain to be approved." if aircraft.battery_health_pct is not None else "Battery health evidence is missing."))
        checks.append(_check("payload_limits", "PASS" if aircraft.max_payload_g is not None and aircraft.max_payload_g > 0 else "NOT_VERIFIED",
                             "Maximum payload is recorded, but actual carrier plus payload mass is not measured by this software." if aircraft.max_payload_g else "Aircraft payload limit is missing."))
    links = db.query(m.MissionUnit).filter(m.MissionUnit.mission_id == mission.id).all()
    checks.append(_check("manifest", "PASS" if links else "FAIL", f"{len(links)} unit(s) linked to manifest."))
    if aircraft:
        compartments = db.query(m.Compartment).filter(m.Compartment.aircraft_id == aircraft.id).all()
    else:
        compartments = []
    used_codes = {x.compartment_code for x in links}
    used_comps = [x for x in compartments if x.code in used_codes]
    checks.append(_check("compartment_assignment", "PASS" if links and len(used_comps) == len(used_codes) else "FAIL" if links else "NOT_VERIFIED",
                         "Every manifest compartment exists." if links and len(used_comps) == len(used_codes) else "One or more manifest compartments are missing." if links else "Manifest not configured."))
    now = datetime.now(timezone.utc)
    for comp in used_comps:
        label = f"sensor_{comp.code}"
        checks.append(_check(f"{label}_connected", "PASS" if comp.sensor_connected else "FAIL",
                             "Sensor connection flag is active." if comp.sensor_connected else "Sensor reports disconnected."))
        reading_at = parse_iso(comp.last_reading_at)
        checks.append(_check(f"{label}_freshness", "PASS" if reading_at and (now - reading_at).total_seconds() <= 300 else "NOT_VERIFIED",
                             "Reading timestamp is within the 5-minute software freshness window." if reading_at and (now - reading_at).total_seconds() <= 300 else "A recent sensor reading is not verified. The 5-minute window is a software heartbeat only, not a clinical validation limit."))
        checks.append(_check(f"{label}_calibration", "PASS" if comp.calibration_status == "VALID" and comp.calibration_due_at and parse_iso(comp.calibration_due_at) and parse_iso(comp.calibration_due_at) > now else "NOT_VERIFIED",
                             "Calibration record is current." if comp.calibration_status == "VALID" and comp.calibration_due_at and parse_iso(comp.calibration_due_at) and parse_iso(comp.calibration_due_at) > now else "Current calibration certificate/status is not verified."))
        if comp.product == "PLATELETS":
            checks.append(_check(f"{label}_agitation", "PASS" if comp.agitation_status == "OPERATIONAL" else "NOT_VERIFIED",
                                 f"Platelet agitation status is {comp.agitation_status}; physical operation has not been independently proven."))
        checks.append(_check(f"{label}_power", "PASS" if comp.power_status == "OPERATIONAL" else "NOT_VERIFIED",
                             f"Compartment power status is {comp.power_status}."))
    for missing in ("weather", "airspace_authorisation", "route_risk_assessment", "communications_contingency",
                    "payload_mass_and_centre_of_gravity", "carrier_lock_and_seal"):
        checks.append(_check(missing, "NOT_VERIFIED", "Required evidence is not represented by a verified data source in this release."))
    return checks


@router.post("/missions/{mission_ref}/readiness")
def assess_mission_readiness(mission_ref: str, db: Session = Depends(get_db),
                             user: m.User = Depends(require_roles(ROLE_ADMIN, ROLE_AVIATION_OPERATOR, ROLE_DISPATCHER))):
    mission = _find_mission(db, mission_ref)
    checks = _mission_readiness(db, mission)
    statuses = {x["status"] for x in checks}
    overall = "BLOCKED" if "FAIL" in statuses else "NOT_VERIFIED" if "NOT_VERIFIED" in statuses else "SOFTWARE_CHECKS_PASS"
    row = m.ReadinessAssessment(
        id=new_id("rdy"), mission_id=mission.id, assessed_at=now_iso(), assessed_by=user.display_name,
        overall_status=overall, checks_json=json.dumps(checks, separators=(",", ":"), sort_keys=True),
        data_basis="DATABASE_RECORDS_AND_UNVERIFIED_EXTERNAL_EVIDENCE", explicitly_not_authorisation=1,
    )
    db.add(row)
    audit(db, user, "MISSION_READINESS_ASSESSED", "mission", mission.ref,
          f"Assessment {overall}; explicitly non-authorising; {len(checks)} checks.")
    db.commit()
    return {"assessment_id": row.id, "mission_ref": mission.ref, "assessed_at": row.assessed_at,
            "overall_status": overall, "checks": checks,
            "authorises_dispatch": False, "authorises_flight": False,
            "disclaimer": "This software assessment is not an aviation approval, clinical release, carrier validation or flight authorisation."}


@router.get("/missions/{mission_ref}/readiness")
def get_mission_readiness(mission_ref: str, db: Session = Depends(get_db),
                          user: m.User = Depends(require_roles(ROLE_ADMIN, ROLE_AVIATION_OPERATOR, ROLE_DISPATCHER))):
    mission = _find_mission(db, mission_ref)
    row = db.query(m.ReadinessAssessment).filter(m.ReadinessAssessment.mission_id == mission.id).order_by(
        m.ReadinessAssessment.assessed_at.desc()
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="No readiness assessment has been recorded.")
    return {"assessment_id": row.id, "mission_ref": mission.ref, "assessed_at": row.assessed_at,
            "overall_status": row.overall_status, "checks": json.loads(row.checks_json),
            "authorises_dispatch": False, "authorises_flight": False}
