"""Short-lived phone-to-dashboard field simulator pairing.

Pairing is process-local and intended for a single backend instance in development.
It carries sensor estimates only; it cannot command aircraft or change mission state.
"""
import base64
import hashlib
import secrets
import time
from threading import RLock
from typing import Literal

import qrcode
from qrcode.image.svg import SvgPathImage
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field
from io import BytesIO

from .. import models as m
from ..security import get_current_user

router = APIRouter(prefix="/api/mobile-pairing", tags=["mobile field simulator"])
_LOCK = RLock()
_SESSIONS: dict[str, dict] = {}
_PAIR_TTL = 180
_DEVICE_TTL = 8 * 60 * 60


def _digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _purge() -> None:
    now = time.time()
    for key in list(_SESSIONS):
        item = _SESSIONS[key]
        if (item["device_expires_at"] <= now if item.get("device_expires_at") else item["expires_at"] <= now):
            _SESSIONS.pop(key, None)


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
    source: str = "PHONE_BROWSER_GPS"
    sequence: int = Field(default=0, ge=0, le=9007199254740991)


def _session(pair_id: str) -> dict:
    item = _SESSIONS.get(pair_id)
    if not item or (item["device_expires_at"] <= time.time() if item.get("device_expires_at") else item["expires_at"] <= time.time()):
        raise HTTPException(status_code=404, detail="Pairing session expired. Generate a new QR code.")
    return item


@router.post("/create")
def create_pairing(request: Request, body: CreateIn = CreateIn(), _user: m.User = Depends(get_current_user)):
    with _LOCK:
        _purge()
        pair_id = secrets.token_urlsafe(12)
        code = secrets.token_urlsafe(32)
        now = time.time()
        _SESSIONS[pair_id] = {
            "pair_hash": _digest(code), "expires_at": now + _PAIR_TTL,
            "device_hash": None, "device_expires_at": None, "device_label": None,
            "latest": None, "samples": [], "connected_at": None,
            "last_telemetry_sequence": -1, "last_captured_at_ms": None,
            "purpose": body.purpose, "owner": str(_user.id), "control": None,
        }
    # The pairing secret is placed in the URL fragment, which browsers do not send to the server.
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
def connect_phone(body: ConnectIn):
    with _LOCK:
        _purge()
        match = next(((key, value) for key, value in _SESSIONS.items()
                      if value["device_hash"] is None and secrets.compare_digest(value["pair_hash"], _digest(body.pairing_code))), None)
        if not match:
            raise HTTPException(status_code=410, detail="Pairing code is invalid, expired or already used.")
        pair_id, item = match
        device_token = secrets.token_urlsafe(40)
        item["device_hash"] = _digest(device_token)
        item["device_expires_at"] = time.time() + _DEVICE_TTL
        item["device_label"] = body.device_label[:80]
        item["connected_at"] = time.time()
        item["pair_hash"] = ""
        return {"pair_id": pair_id, "device_token": device_token, "expires_in_seconds": _DEVICE_TTL, "purpose": item["purpose"]}


def _device_session(authorization: str | None) -> tuple[str, dict]:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Phone pairing token required.")
    token = authorization[7:]
    with _LOCK:
        _purge()
        for pair_id, item in _SESSIONS.items():
            if item.get("device_hash") and secrets.compare_digest(item["device_hash"], _digest(token)):
                return pair_id, item
    raise HTTPException(status_code=401, detail="Phone pairing token expired or revoked.")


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


@router.post("/control")
def submit_control(body: ControlIn, authorization: str | None = Header(default=None)):
    """Accept remote-control inputs independently of GPS availability."""
    pair_id, item = _device_session(authorization)
    if item["purpose"] == "flight":
        with _LOCK:
            current = _SESSIONS.get(pair_id)
            if current is None:
                raise HTTPException(status_code=401, detail="Pairing session expired.")
            previous = current["control"]
            if previous and (body.sequence <= previous["sequence"] or body.command_id < previous["command_id"]):
                return {"accepted": False}
            current["control"] = {**body.model_dump(), "received_at_ms": int(time.time() * 1000)}
            return {"accepted": True}
    record = {
        **(item.get("latest") or {}),
        "pitch_deg": body.pitch * 30,
        "roll_deg": body.roll * 30,
        "acceleration_z_mps2": body.climb * 3,
        "engine_started": body.engine_started,
        "throttle_pct": body.throttle_pct,
        "control_captured_at_ms": body.captured_at_ms,
        "control_received_at_ms": int(time.time() * 1000),
        "control_source": "PHONE_REMOTE",
    }
    with _LOCK:
        current = _SESSIONS.get(pair_id)
        if current is None:
            raise HTTPException(status_code=401, detail="Pairing session expired.")
        current["latest"] = record
    return {"accepted": True, "received_at_ms": record["control_received_at_ms"]}


@router.post("/telemetry")
def submit_telemetry(body: TelemetryIn, authorization: str | None = Header(default=None)):
    pair_id, item = _device_session(authorization)
    if item["purpose"] == "flight":
        raise HTTPException(status_code=400, detail="Flight controller does not collect telemetry.")
    now_ms = int(time.time() * 1000)
    if body.captured_at_ms < now_ms - 120_000:
        raise HTTPException(status_code=422, detail="Telemetry timestamp is too old; check the phone clock and reconnect.")
    if body.captured_at_ms > now_ms + 30_000:
        raise HTTPException(status_code=422, detail="Telemetry timestamp is in the future; check the phone clock.")
    record = body.model_dump()
    record["received_at_ms"] = now_ms
    with _LOCK:
        current = _SESSIONS.get(pair_id)
        if current is None or current.get("device_hash") is None:
            raise HTTPException(status_code=401, detail="Pairing session expired.")
        if body.sequence <= current["last_telemetry_sequence"]:
            raise HTTPException(status_code=409, detail="Duplicate or out-of-order telemetry sequence.")
        previous_time = current.get("last_captured_at_ms")
        if previous_time is not None and body.captured_at_ms < previous_time:
            raise HTTPException(status_code=409, detail="Telemetry capture time moved backwards.")
        current["last_telemetry_sequence"] = body.sequence
        current["last_captured_at_ms"] = body.captured_at_ms
        current["latest"] = record
        current["samples"].append(record)
        current["samples"] = current["samples"][-1000:]
    return {"accepted": True, "received_at_ms": record["received_at_ms"]}


@router.get("/{pair_id}")
def pairing_status(pair_id: str, _user: m.User = Depends(get_current_user)):
    with _LOCK:
        _purge()
        item = _session(pair_id)
        if item["owner"] != str(_user.id):
            raise HTTPException(status_code=404, detail="Pairing session not found.")
        if item["purpose"] == "flight":
            control = item["control"]
            return {"pair_id": pair_id, "connected": item["device_hash"] is not None,
                    "device_label": item["device_label"], "control": control,
                    "control_age_ms": max(0, int(time.time() * 1000) - control["received_at_ms"]) if control else None}
        return {"pair_id": pair_id, "connected": item["device_hash"] is not None,
                "device_label": item["device_label"], "connected_at": item["connected_at"],
                "latest": item["latest"], "sample_count": len(item["samples"]),
                "samples": item["samples"][-100:], "expires_at": item["device_expires_at"] or item["expires_at"]}


@router.delete("/{pair_id}")
def revoke_pairing(pair_id: str, _user: m.User = Depends(get_current_user)):
    with _LOCK:
        item = _SESSIONS.get(pair_id)
        if item and item["owner"] != str(_user.id):
            raise HTTPException(status_code=404, detail="Pairing session not found.")
        _SESSIONS.pop(pair_id, None)
    return {"revoked": True}

