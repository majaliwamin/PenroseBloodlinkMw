"""Durable phone-to-dashboard pairing for the Bloodlink field/flight simulator.

Sessions live in the configured SQL database, so they are shared across workers and
survive restarts. Phone data remains simulation telemetry only; no aircraft or mission
actuator is connected to this API.
"""
import base64
import hashlib
import json
import secrets
import time
from io import BytesIO
from typing import Literal

import qrcode
from qrcode.image.svg import SvgPathImage
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from .. import models as m
from ..database import get_db
from ..security import get_current_user

router = APIRouter(prefix="/api/mobile-pairing", tags=["mobile field simulator"])
_PAIR_TTL = 180
_DEVICE_TTL = 8 * 60 * 60  # sliding inactivity window
_RENEW_INTERVAL = 60 * 60
_MAX_SAMPLES = 1000


def _digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _decode(value):
    return json.loads(value) if value else None


def _purge(db: Session, now: float) -> None:
    db.execute(text("""
        DELETE FROM mobile_pairing_sessions
        WHERE (device_expires_at IS NOT NULL AND device_expires_at <= :now)
           OR (device_expires_at IS NULL AND expires_at <= :now)
    """), {"now": now})


def _row(db: Session, pair_id: str, *, lock: bool = False):
    query = "SELECT * FROM mobile_pairing_sessions WHERE pair_id = :pair_id"
    if lock and db.bind and db.bind.dialect.name == "postgresql":
        query += " FOR UPDATE"
    result = db.execute(text(query), {"pair_id": pair_id}).mappings().first()
    if not result:
        raise HTTPException(status_code=404, detail="Pairing session expired or not found. Generate a new QR code.")
    item = dict(result)
    if (item["device_expires_at"] or item["expires_at"]) <= time.time():
        db.execute(text("DELETE FROM mobile_pairing_sessions WHERE pair_id = :id"), {"id": pair_id})
        db.commit()
        raise HTTPException(status_code=404, detail="Pairing session expired. Generate a new QR code.")
    item["latest"] = _decode(item.pop("latest_json"))
    item["samples"] = _decode(item.pop("samples_json")) or []
    item["control"] = _decode(item.pop("control_json"))
    return item


def _device_session(db: Session, authorization: str | None):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Phone pairing token required.")
    token = authorization[7:].strip()
    if not token or len(token) > 256:
        raise HTTPException(status_code=401, detail="Phone pairing token expired or revoked.")
    now = time.time()
    result = db.execute(text("""
        SELECT pair_id, purpose, device_expires_at FROM mobile_pairing_sessions
        WHERE device_hash = :digest AND device_expires_at > :now
    """), {"digest": _digest(token), "now": now}).mappings().first()
    if not result:
        db.commit()
        raise HTTPException(status_code=401, detail="Phone pairing token expired or revoked.")
    # Renew only periodically, inside the authenticated request transaction.
    # Ordinary heartbeat traffic keeps the pairing alive without another QR scan.
    if result["device_expires_at"] - now < _DEVICE_TTL - _RENEW_INTERVAL:
        db.execute(text("""UPDATE mobile_pairing_sessions SET device_expires_at=:expires
                    WHERE pair_id=:id AND device_hash=:digest AND device_expires_at>:now"""),
                   {"expires": now + _DEVICE_TTL, "id": result["pair_id"], "digest": _digest(token), "now": now})
    return result["pair_id"], result["purpose"]


class CreateIn(BaseModel):
    purpose: Literal["field", "flight"] = "field"


class ConnectIn(BaseModel):
    pairing_code: str = Field(min_length=32, max_length=128)
    device_label: str = Field(default="Android phone", max_length=80)


class TelemetryIn(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    altitude_m: float | None = Field(default=None, ge=-1000, le=100000)
    horizontal_accuracy_m: float = Field(ge=0, le=100000)
    vertical_accuracy_m: float | None = Field(default=None, ge=0, le=100000)
    speed_mps: float | None = Field(default=None, ge=0, le=2000)
    gps_heading_deg: float | None = Field(default=None, ge=0, le=360)
    device_heading_deg: float | None = Field(default=None, ge=0, le=360)
    pitch_deg: float | None = Field(default=None, ge=-360, le=360)
    roll_deg: float | None = Field(default=None, ge=-360, le=360)
    acceleration_x_mps2: float | None = Field(default=None, ge=-200, le=200)
    acceleration_y_mps2: float | None = Field(default=None, ge=-200, le=200)
    acceleration_z_mps2: float | None = Field(default=None, ge=-200, le=200)
    engine_started: bool = False
    throttle_pct: float = Field(default=0, ge=0, le=100)
    captured_at_ms: int = Field(ge=0)
    source: str = Field(default="PHONE_BROWSER_GPS", max_length=40)
    sequence: int = Field(default=0, ge=0, le=9007199254740991)


class ControlIn(BaseModel):
    pitch: float = Field(default=0, ge=-1, le=1)
    roll: float = Field(default=0, ge=-1, le=1)
    climb: float = Field(default=0, ge=-1, le=1)
    engine_started: bool = False
    throttle_pct: float = Field(default=0, ge=0, le=100)
    captured_at_ms: int = Field(ge=0)
    yaw: float = Field(default=0, ge=-1, le=1)
    sequence: int = Field(default=0, ge=0, le=9007199254740991)
    command_id: int = Field(default=0, ge=0, le=9007199254740991)
    command: Literal["none", "start", "stop", "takeoff", "land", "emergency"] = "none"


class FlightDashboardIn(BaseModel):
    enabled: bool
    phase: Literal["OFF", "STARTING", "READY", "FLYING", "LANDING", "EMERGENCY", "SAFE_STOP", "STOPPING"]
    message: str = Field(max_length=240)
    command_id: int = Field(ge=0, le=9007199254740991)


def _dashboard(item):
    latest = item["latest"]
    if not latest or "published_at_ms" not in latest:
        return None
    return {**latest, "age_ms": max(0, int(time.time()*1000)-latest["published_at_ms"])}


def _flight_status(pair_id, item):
    control = item["control"]
    return {"pair_id": pair_id, "connected": item["device_hash"] is not None,
            "device_label": item["device_label"], "control": control,
            "control_age_ms": max(0, int(time.time()*1000)-control["received_at_ms"]) if control else None}


@router.post("/{pair_id}/flight-sync")
def flight_sync(pair_id: str, body: FlightDashboardIn, user: m.User = Depends(get_current_user),
                db: Session = Depends(get_db)):
    item = _row(db, pair_id)
    if item["owner_id"] != str(user.id) or item["purpose"] != "flight":
        raise HTTPException(status_code=404, detail="Flight pairing session not found.")
    latest = item["latest"] or {}
    state = body.model_dump()
    now = int(time.time()*1000)
    # Only write when the flight state changes or the dashboard heartbeat is due.
    if any(latest.get(k) != v for k, v in state.items()) or now-latest.get("published_at_ms", 0) >= 2000:
        db.execute(text("UPDATE mobile_pairing_sessions SET latest_json=:latest WHERE pair_id=:id"),
                   {"latest": json.dumps({**state, "published_at_ms": now}, separators=(",", ":")), "id": pair_id})
    db.commit()
    return _flight_status(pair_id, item)


@router.post("/create")
def create_pairing(request: Request, body: CreateIn = CreateIn(),
                   user: m.User = Depends(get_current_user), db: Session = Depends(get_db)):
    now = time.time()
    _purge(db, now)
    pair_id, code = secrets.token_urlsafe(12), secrets.token_urlsafe(32)
    db.execute(text("""
        INSERT INTO mobile_pairing_sessions
        (pair_id, owner_id, purpose, pair_hash, expires_at, samples_json, last_telemetry_sequence)
        VALUES (:id, :owner, :purpose, :pair_hash, :expires, '[]', -1)
    """), {"id": pair_id, "owner": str(user.id), "purpose": body.purpose,
          "pair_hash": _digest(code), "expires": now + _PAIR_TTL})
    db.commit()
    connect_url = f"{str(request.base_url).rstrip('/')}/mobile-connect#code={code}"
    if body.purpose == "flight":
        connect_url += "&mode=flight"
    qr = qrcode.QRCode(box_size=7, border=3)
    qr.add_data(connect_url)
    qr.make(fit=True)
    image = qr.make_image(image_factory=SvgPathImage)
    buffer = BytesIO()
    image.save(buffer)
    qr_svg = base64.b64encode(buffer.getvalue()).decode("ascii")
    return {"pair_id": pair_id, "expires_in_seconds": _PAIR_TTL,
            "connect_url": connect_url, "qr_svg_data": f"data:image/svg+xml;base64,{qr_svg}"}


@router.post("/connect")
def connect_phone(body: ConnectIn, db: Session = Depends(get_db)):
    now = time.time()
    _purge(db, now)
    digest = _digest(body.pairing_code)
    query = "SELECT pair_id FROM mobile_pairing_sessions WHERE pair_hash = :digest AND device_hash IS NULL AND expires_at > :now"
    if db.bind and db.bind.dialect.name == "postgresql":
        query += " FOR UPDATE"
    found = db.execute(text(query), {"digest": digest, "now": now}).first()
    if not found:
        db.commit()
        raise HTTPException(status_code=410, detail="Pairing code is invalid, expired or already used.")
    pair_id = found[0]
    device_token = secrets.token_urlsafe(40)
    changed = db.execute(text("""
        UPDATE mobile_pairing_sessions
        SET pair_hash = NULL, device_hash = :device_hash, device_expires_at = :expires,
            device_label = :label, connected_at = :connected
        WHERE pair_id = :id AND pair_hash = :pair_hash AND device_hash IS NULL
    """), {"device_hash": _digest(device_token), "expires": now + _DEVICE_TTL,
          "label": body.device_label.strip()[:80] or "Android phone",
          "connected": now, "id": pair_id, "pair_hash": digest})
    if changed.rowcount != 1:
        db.rollback()
        raise HTTPException(status_code=410, detail="Pairing code is invalid, expired or already used.")
    purpose = db.execute(text("SELECT purpose FROM mobile_pairing_sessions WHERE pair_id=:id"),
                         {"id": pair_id}).scalar_one()
    db.commit()
    return {"pair_id": pair_id, "device_token": device_token,
            "expires_in_seconds": _DEVICE_TTL, "purpose": purpose, "server_time_ms": int(time.time()*1000)}


@router.post("/resume")
def resume_phone(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    """Recover a paired browser after reload or clock suspension, never replay inputs."""
    pair_id, purpose = _device_session(db, authorization)
    item = _row(db, pair_id, lock=True)
    now = int(time.time()*1000)
    latest = item["latest"] or {}
    old = item["control"] or {}
    if purpose == "flight":
        # Supersede requests still in flight from the previous page instance.
        sequence = min(9007199254740990, old.get("sequence", 0) + 1024)
        command_id = min(9007199254740990, old.get("command_id", 0) + 1024)
        frame = ControlIn(sequence=sequence, command_id=command_id, command="stop",
                          captured_at_ms=now).model_dump()
        frame["received_at_ms"] = now
        db.execute(text("UPDATE mobile_pairing_sessions SET control_json=:control WHERE pair_id=:id"),
                   {"control": json.dumps(frame, separators=(",", ":")), "id": pair_id})
    else:
        sequence = min(9007199254740990, latest.get("field_control_sequence", 0) + 1024)
        command_id = 0
        latest.update(field_control_sequence=sequence, pitch_deg=0, roll_deg=0,
                      acceleration_z_mps2=0, engine_started=False, throttle_pct=0,
                      control_received_at_ms=now, control_captured_at_ms=now)
        db.execute(text("UPDATE mobile_pairing_sessions SET latest_json=:latest, last_telemetry_sequence=:seq WHERE pair_id=:id"),
                   {"latest": json.dumps(latest, separators=(",", ":")), "seq": min(9007199254740990, item["last_telemetry_sequence"]+1024), "id": pair_id})
    db.commit()
    return {"pair_id": pair_id, "purpose": purpose, "sequence": sequence, "command_id": command_id,
            "telemetry_sequence": min(9007199254740990, item["last_telemetry_sequence"]+1024),
            "server_time_ms": now}


@router.post("/control")
def submit_control(body: ControlIn, authorization: str | None = Header(default=None),
                   db: Session = Depends(get_db)):
    pair_id, purpose = _device_session(db, authorization)
    now_ms = int(time.time() * 1000)
    if body.captured_at_ms < now_ms - 120_000 or body.captured_at_ms > now_ms + 30_000:
        raise HTTPException(status_code=422, detail="Control input timestamp is outside the accepted time window.")
    if purpose == "flight":
        # Reject severely delayed flight commands rather than reviving old input.
        if body.captured_at_ms < now_ms - 6000:
            raise HTTPException(status_code=422, detail="Flight input expired.")
        item = _row(db, pair_id, lock=True)
        previous = item["control"]
        if previous and (body.sequence <= previous["sequence"] or body.command_id < previous["command_id"]):
            db.rollback()
            return {"accepted": False, "dashboard": _dashboard(item), "server_time_ms": int(time.time()*1000)}
        control = {**body.model_dump(), "received_at_ms": now_ms}
        db.execute(text("UPDATE mobile_pairing_sessions SET control_json=:control WHERE pair_id=:id"),
                   {"control": json.dumps(control, separators=(",", ":")), "id": pair_id})
        db.commit()
        return {"accepted": True, "received_at_ms": now_ms, "dashboard": _dashboard(item), "server_time_ms": int(time.time()*1000)}
    item = _row(db, pair_id, lock=True)
    previous_sequence = (item["latest"] or {}).get("field_control_sequence", -1)
    if body.sequence <= previous_sequence:
        db.rollback()
        return {"accepted": False}
    record = {
        **(item["latest"] or {}), "pitch_deg": body.pitch * 30, "roll_deg": body.roll * 30,
        "acceleration_z_mps2": body.climb * 3, "engine_started": body.engine_started,
        "throttle_pct": body.throttle_pct, "control_captured_at_ms": body.captured_at_ms,
        "control_received_at_ms": now_ms, "control_source": "PHONE_REMOTE",
        "field_control_sequence": body.sequence,
    }
    db.execute(text("UPDATE mobile_pairing_sessions SET latest_json=:latest WHERE pair_id=:id"),
               {"latest": json.dumps(record, separators=(",", ":")), "id": pair_id})
    db.commit()
    return {"accepted": True, "received_at_ms": record["control_received_at_ms"]}


@router.post("/telemetry")
def submit_telemetry(body: TelemetryIn, authorization: str | None = Header(default=None),
                     db: Session = Depends(get_db)):
    pair_id, purpose = _device_session(db, authorization)
    if purpose == "flight":
        raise HTTPException(status_code=400, detail="Flight controller does not collect telemetry.")
    now_ms = int(time.time() * 1000)
    if body.captured_at_ms < now_ms - 120_000:
        raise HTTPException(status_code=422, detail="Telemetry timestamp is too old; check the phone clock and reconnect.")
    if body.captured_at_ms > now_ms + 30_000:
        raise HTTPException(status_code=422, detail="Telemetry timestamp is in the future; check the phone clock.")
    item = _row(db, pair_id, lock=True)
    if item["device_hash"] is None or item["device_expires_at"] <= time.time():
        raise HTTPException(status_code=401, detail="Pairing session expired.")
    if body.sequence <= item["last_telemetry_sequence"]:
        db.rollback()
        raise HTTPException(status_code=409, detail="Duplicate or out-of-order telemetry sequence.")
    previous_time = item["last_captured_at_ms"]
    if previous_time is not None and body.captured_at_ms < previous_time:
        db.rollback()
        raise HTTPException(status_code=409, detail="Telemetry capture time moved backwards.")
    record = body.model_dump()
    # Telemetry refreshes latest GPS data but must not reset the independent
    # remote-control replay counter stored in the same JSON document.
    if item["latest"]:
        for key in ("field_control_sequence", "control_received_at_ms", "control_captured_at_ms", "control_source"):
            if key in item["latest"]:
                record[key] = item["latest"][key]
    record["received_at_ms"] = now_ms
    samples = (item["samples"] + [record])[-_MAX_SAMPLES:]
    db.execute(text("""
        UPDATE mobile_pairing_sessions SET last_telemetry_sequence=:sequence,
          last_captured_at_ms=:captured, latest_json=:latest, samples_json=:samples
        WHERE pair_id=:id
    """), {"sequence": body.sequence, "captured": body.captured_at_ms,
          "latest": json.dumps(record, separators=(",", ":")),
          "samples": json.dumps(samples, separators=(",", ":")), "id": pair_id})
    db.commit()
    return {"accepted": True, "received_at_ms": now_ms}


@router.get("/{pair_id}")
def pairing_status(pair_id: str, user: m.User = Depends(get_current_user), db: Session = Depends(get_db)):
    item = _row(db, pair_id)
    if item["owner_id"] != str(user.id):
        db.rollback()
        raise HTTPException(status_code=404, detail="Pairing session not found.")
    db.commit()
    if item["purpose"] == "flight":
        return _flight_status(pair_id, item)
    return {"pair_id": pair_id, "connected": item["device_hash"] is not None,
            "device_label": item["device_label"], "connected_at": item["connected_at"],
            "latest": item["latest"], "sample_count": len(item["samples"]),
            "samples": item["samples"][-100:],
            "expires_at": item["device_expires_at"] or item["expires_at"]}


@router.delete("/{pair_id}")
def revoke_pairing(pair_id: str, user: m.User = Depends(get_current_user), db: Session = Depends(get_db)):
    item = db.execute(text("SELECT owner_id FROM mobile_pairing_sessions WHERE pair_id=:id"),
                      {"id": pair_id}).first()
    if item and item[0] != str(user.id):
        raise HTTPException(status_code=404, detail="Pairing session not found.")
    db.execute(text("DELETE FROM mobile_pairing_sessions WHERE pair_id=:id"), {"id": pair_id})
    db.commit()
    return {"revoked": True}
