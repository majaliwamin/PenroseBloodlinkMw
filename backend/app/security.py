"""Authentication (signed demo tokens), password hashing and role-based access control."""
import base64
import hashlib
import hmac
import json
import os
import secrets
import time

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import AUTH_MODE, PBKDF2_ITERATIONS, SECRET_KEY, TOKEN_TTL_SECONDS
from .database import get_db
from .models import AuditChainState, AuditLog, User
from .utils import new_id, now_iso

# ---- Roles -------------------------------------------------------------------------------
ROLE_CONTROL_DIRECTOR = "control_director"
ROLE_DISPATCHER = "dispatcher"
ROLE_BLOOD_BANK_OFFICER = "blood_bank_officer"
ROLE_AVIATION_OPERATOR = "aviation_operator"
ROLE_HOSPITAL_CLINICIAN = "hospital_clinician"
ROLE_AUDITOR = "auditor"
ROLE_ADMIN = "admin"

ROLES: dict[str, dict] = {
    ROLE_CONTROL_DIRECTOR: {
        "label": "Control Centre Director",
        "description": "Oversees the network. Can review requests, approve missions, view all modules, reports and audit.",
    },
    ROLE_DISPATCHER: {
        "label": "Dispatcher",
        "description": "Creates delivery requests and missions, assigns aircraft, registers hospitals, acknowledges AI advisories.",
    },
    ROLE_BLOOD_BANK_OFFICER: {
        "label": "Blood Bank / Transfusion Officer",
        "description": "Controls blood unit release, quarantine and mission payload manifests. The only role that issues blood units to a mission.",
    },
    ROLE_AVIATION_OPERATOR: {
        "label": "Aviation Operator",
        "description": "Manages aircraft, maintenance records, cold-chain sensor ingestion and demo flight simulation. Cannot start real flights.",
    },
    ROLE_HOSPITAL_CLINICIAN: {
        "label": "Hospital Clinician",
        "description": "Creates delivery requests for their own hospital and views their hospital's requests and missions.",
    },
    ROLE_AUDITOR: {
        "label": "Auditor",
        "description": "Read-only access to all records, reports and the audit trail.",
    },
    ROLE_ADMIN: {
        "label": "System Administrator",
        "description": "User management, settings, demo data reset and audit trail.",
    },
}

ROLE_MATRIX: list[dict] = [
    {"action": "View dashboard and tracking", "roles": list(ROLES.keys())},
    {"action": "View blood inventory", "roles": list(ROLES.keys())},
    {"action": "Register blood units", "roles": [ROLE_BLOOD_BANK_OFFICER, ROLE_ADMIN]},
    {"action": "Quarantine / release / discard blood units", "roles": [ROLE_BLOOD_BANK_OFFICER, ROLE_ADMIN]},
    {"action": "Create delivery requests", "roles": [ROLE_HOSPITAL_CLINICIAN, ROLE_DISPATCHER, ROLE_CONTROL_DIRECTOR, ROLE_ADMIN]},
    {"action": "Approve or reject delivery requests", "roles": [ROLE_BLOOD_BANK_OFFICER, ROLE_DISPATCHER, ROLE_CONTROL_DIRECTOR, ROLE_ADMIN]},
    {"action": "Create missions and assign aircraft", "roles": [ROLE_DISPATCHER, ROLE_CONTROL_DIRECTOR, ROLE_ADMIN]},
    {"action": "Approve missions", "roles": [ROLE_CONTROL_DIRECTOR, ROLE_ADMIN]},
    {"action": "Build mission payload manifest (issue units)", "roles": [ROLE_BLOOD_BANK_OFFICER, ROLE_ADMIN]},
    {"action": "Dispatch mission and run demo flight simulation", "roles": [ROLE_AVIATION_OPERATOR, ROLE_ADMIN]},
    {"action": "Issue real flight commands", "roles": []},
    {"action": "Register / update aircraft and maintenance", "roles": [ROLE_AVIATION_OPERATOR, ROLE_ADMIN]},
    {"action": "Ingest cold-chain readings and demo sensor simulation", "roles": [ROLE_AVIATION_OPERATOR, ROLE_ADMIN]},
    {"action": "Change compartment temperature thresholds", "roles": [ROLE_BLOOD_BANK_OFFICER, ROLE_ADMIN]},
    {"action": "Register / update hospitals", "roles": [ROLE_CONTROL_DIRECTOR, ROLE_DISPATCHER, ROLE_ADMIN]},
    {"action": "View reports and export CSV", "roles": [ROLE_CONTROL_DIRECTOR, ROLE_DISPATCHER, ROLE_BLOOD_BANK_OFFICER, ROLE_AVIATION_OPERATOR, ROLE_AUDITOR, ROLE_ADMIN]},
    {"action": "Acknowledge AI advisories", "roles": [ROLE_CONTROL_DIRECTOR, ROLE_DISPATCHER, ROLE_ADMIN]},
    {"action": "Manage users and demo data reset", "roles": [ROLE_ADMIN]},
    {"action": "View audit trail", "roles": [ROLE_ADMIN, ROLE_AUDITOR, ROLE_CONTROL_DIRECTOR]},
]

# ---- Passwords ---------------------------------------------------------------------------
_PBKDF2_ITERATIONS = PBKDF2_ITERATIONS


def hash_password(password: str) -> str:
    salt = secrets.token_hex(8)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), _PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${_PBKDF2_ITERATIONS}${salt}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _algo, iters, salt, expected = stored.split("$")
        digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), int(iters))
        return hmac.compare_digest(digest.hex(), expected)
    except Exception:
        return False


# ---- Tokens (HMAC-signed, demo grade) ------------------------------------------------------
def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _unb64(text_value: str) -> bytes:
    return base64.urlsafe_b64decode(text_value + "=" * (-len(text_value) % 4))


def create_token(user: User) -> str:
    payload = {
        "sub": user.id, "role": user.role, "ver": user.token_version,
        "exp": int(time.time()) + TOKEN_TTL_SECONDS,
    }
    body = _b64(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = _b64(hmac.new(SECRET_KEY.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest())
    return f"{body}.{sig}"


def decode_token(token: str) -> dict | None:
    try:
        body, sig = token.split(".")
        expected = _b64(hmac.new(SECRET_KEY.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            return None
        payload = json.loads(_unb64(body))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


# ---- FastAPI dependencies ------------------------------------------------------------------
_bearer = HTTPBearer(auto_error=False)


def get_current_user(
    request: Request,
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    if AUTH_MODE == "public_demo":
        # Never accept privileged bearer tokens or cookies in anonymous mode.
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            raise HTTPException(status_code=403, detail="Public DEMO is read-only.")
        return User(id="public-demo-visitor", username="visitor", display_name="Visitor",
                    title="Public DEMO · Read-only", role=ROLE_AUDITOR, active=1, initials="V",
                    hospital_id=None, password_hash="", token_version=0, created_at="")
    bearer_token = creds.credentials if creds and creds.credentials else None
    cookie_token = request.cookies.get("blmw_session")
    using_cookie = bearer_token is None and cookie_token is not None
    if AUTH_MODE == "oidc" and bearer_token:
        raise HTTPException(status_code=401, detail="Bearer-token sign-in is disabled.")
    token = bearer_token or cookie_token
    if not token:
        if AUTH_MODE == "hybrid_demo" and request.method in {"GET", "HEAD", "OPTIONS"}:
            return User(id="public-demo-visitor", username="visitor", display_name="Visitor",
                        title="Public DEMO · Read-only", role=ROLE_AUDITOR, active=1, initials="V",
                        hospital_id=None, password_hash="", token_version=0, created_at="")
        raise HTTPException(status_code=401, detail="Authentication required.")
    if using_cookie and request.method not in {"GET", "HEAD", "OPTIONS"}:
        csrf_cookie = request.cookies.get("blmw_csrf", "")
        csrf_header = request.headers.get("x-csrf-token", "")
        if not csrf_cookie or not hmac.compare_digest(csrf_cookie.encode(), csrf_header.encode()):
            raise HTTPException(status_code=403, detail="CSRF validation failed.")
    payload = decode_token(token)
    if not payload:
        raise HTTPException(status_code=401, detail="Session expired or token is invalid. Sign in again.")
    user = db.get(User, payload.get("sub"))
    if not user or not user.active:
        raise HTTPException(status_code=401, detail="User account is not active.")
    if int(payload.get("ver", 0)) != user.token_version:
        raise HTTPException(status_code=401, detail="Session has been revoked. Sign in again.")
    if AUTH_MODE == "hybrid_demo" and request.method not in {"GET", "HEAD", "OPTIONS"}:
        if user.username not in {"dr.majaliwa", "admin"} and request.url.path != "/api/auth/logout":
            raise HTTPException(status_code=403, detail="Editing is restricted to designated accounts.")
    return user


def require_roles(*roles: str):
    allowed = set(roles)

    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed:
            raise HTTPException(
                status_code=403,
                detail=f"Permission denied: role '{user.role}' cannot perform this action.",
            )
        return user

    return dependency


def client_ip(request: Request | None) -> str:
    if request is None or request.client is None:
        return ""
    return request.client.host or ""


def audit(db: Session, user: User | None, action: str, entity: str = "", entity_id: str = "", detail: str = "") -> None:
    state = db.query(AuditChainState).filter(AuditChainState.id == 1).with_for_update().first()
    if state is None:
        state = AuditChainState(id=1, last_hash="")
        db.add(state)
        db.flush()
    entry = AuditLog(
        id=new_id("aud"),
        at=now_iso(),
        actor_id=user.id if user else "system",
        actor_name=user.display_name if user else "System",
        role=user.role if user else "system",
        action=action,
        entity=entity,
        entity_id=entity_id,
        detail=detail[:2000],
        previous_hash=state.last_hash,
    )
    serialized = json.dumps(
        [entry.id, entry.at, entry.actor_id, entry.actor_name, entry.role, entry.action, entry.entity,
         entry.entity_id, entry.detail, entry.previous_hash],
        ensure_ascii=True, separators=(",", ":"),
    ).encode("utf-8")
    entry.entry_hash = hashlib.sha256(serialized).hexdigest()
    state.last_hash = entry.entry_hash
    db.add(entry)


def verify_audit_chain(db: Session) -> dict:
    rows = db.query(AuditLog).all()
    previous_hash = ""
    verified = 0
    legacy = 0
    hashed_rows = {}
    for entry in rows:
        if not entry.entry_hash:
            legacy += 1
            continue
        if entry.entry_hash in hashed_rows:
            return {"valid": False, "verified_entries": verified, "legacy_entries": legacy, "failed_entry_id": entry.id}
        hashed_rows[entry.entry_hash] = entry
    entries_by_previous: dict[str, list[AuditLog]] = {}
    for entry in hashed_rows.values():
        entries_by_previous.setdefault(entry.previous_hash or "", []).append(entry)
    while previous_hash in entries_by_previous:
        candidates = entries_by_previous.pop(previous_hash)
        if len(candidates) != 1:
            return {"valid": False, "verified_entries": verified, "legacy_entries": legacy,
                    "failed_entry_id": candidates[0].id}
        entry = candidates[0]
        serialized = json.dumps(
            [entry.id, entry.at, entry.actor_id, entry.actor_name, entry.role, entry.action, entry.entity,
             entry.entity_id, entry.detail, entry.previous_hash],
            ensure_ascii=True, separators=(",", ":"),
        ).encode("utf-8")
        expected = hashlib.sha256(serialized).hexdigest()
        if not hmac.compare_digest(entry.entry_hash, expected):
            return {"valid": False, "verified_entries": verified, "legacy_entries": legacy, "failed_entry_id": entry.id}
        previous_hash = entry.entry_hash
        verified += 1
    if entries_by_previous:
        entry = next(iter(entries_by_previous.values()))[0]
        return {"valid": False, "verified_entries": verified, "legacy_entries": legacy, "failed_entry_id": entry.id}
    state = db.get(AuditChainState, 1)
    if state and state.last_hash != previous_hash:
        return {"valid": False, "verified_entries": verified, "legacy_entries": legacy, "failed_entry_id": "chain_head"}
    return {"valid": True, "verified_entries": verified, "legacy_entries": legacy, "failed_entry_id": None}


def add_alert(db: Session, severity: str, category: str, title: str, message: str = "", source_ref: str = "") -> bool:
    from .models import Alert
    existing = db.query(Alert).filter(
        Alert.severity == severity,
        Alert.category == category,
        Alert.title == title,
        Alert.source_ref == source_ref,
        Alert.read == 0,
    ).order_by(Alert.at.desc()).first()
    if existing:
        existing.at = now_iso()
        existing.message = message
        return False
    db.add(Alert(
        id=new_id("alr"), at=now_iso(), severity=severity, category=category,
        title=title, message=message, source_ref=source_ref, read=0,
    ))
    return True
