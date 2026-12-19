"""Administration: users, roles, audit trail, settings, open questions and demo reset."""
import re

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import models as m
from ..config import (
    APP_VERSION, AUTH_MODE, DB_TARGET, DEMO_MODE, FLIGHT_OPS_ENABLED, OIDC_CONFIGURED, OIDC_ISSUER_URL,
    REAL_BLOOD_TRANSPORT_ENABLED,
)
from ..database import get_db
from ..open_questions import OPEN_QUESTIONS
from ..security import (
    ROLE_ADMIN, ROLE_AUDITOR, ROLE_CONTROL_DIRECTOR, ROLES, ROLE_MATRIX, audit, get_current_user, hash_password,
    require_roles, verify_audit_chain,
)
from ..seed import seed_demo
from ..utils import new_id, now_iso
from .auth import user_public

router = APIRouter(prefix="/api/admin", tags=["admin"])

USERNAME_RE = re.compile(r"^[a-z0-9._-]{3,32}$")
ADMIN_VIEW = (ROLE_ADMIN, ROLE_AUDITOR, ROLE_CONTROL_DIRECTOR)


@router.get("/users")
def list_users(db: Session = Depends(get_db), user: m.User = Depends(require_roles(ROLE_ADMIN))):
    rows = db.query(m.User).order_by(m.User.created_at).all()
    return {"users": [user_public(u, db) for u in rows]}


class UserIn(BaseModel):
    username: str = Field(min_length=3, max_length=32)
    display_name: str = Field(min_length=2, max_length=80)
    title: str = Field(default="", max_length=80)
    role: str
    hospital_id: str | None = None
    password: str = Field(min_length=8, max_length=72)


class UserPatch(BaseModel):
    display_name: str | None = Field(default=None, min_length=2, max_length=80)
    title: str | None = Field(default=None, max_length=80)
    role: str | None = None
    active: bool | None = None
    password: str | None = Field(default=None, min_length=8, max_length=72)


@router.post("/users", status_code=201)
def create_user(body: UserIn, db: Session = Depends(get_db), user: m.User = Depends(require_roles(ROLE_ADMIN))):
    username = body.username.strip().lower()
    if not USERNAME_RE.match(username):
        raise HTTPException(status_code=422, detail="Username must be 3–32 characters: lowercase letters, numbers, dot, dash or underscore.")
    if db.query(m.User).filter(m.User.username == username).first():
        raise HTTPException(status_code=409, detail="Username already exists.")
    if body.role not in ROLES:
        raise HTTPException(status_code=422, detail=f"Unknown role. Allowed: {', '.join(ROLES.keys())}.")
    if body.role == "hospital_clinician" and not (body.hospital_id and db.get(m.Hospital, body.hospital_id)):
        raise HTTPException(status_code=422, detail="Hospital clinicians must be linked to a valid hospital.")
    initials = "".join(w[0] for w in body.display_name.replace("Dr.", " ").split() if w)[:2].upper() or "U"
    u = m.User(id=new_id("usr"), username=username, display_name=body.display_name, title=body.title, role=body.role,
               hospital_id=body.hospital_id if body.role == "hospital_clinician" else None,
               password_hash=hash_password(body.password), active=1, initials=initials, created_at=now_iso())
    db.add(u)
    audit(db, user, "USER_CREATED", "user", u.username, f"Role {body.role}.")
    db.commit()
    return user_public(u, db)


class OidcIdentityIn(BaseModel):
    subject: str = Field(min_length=1, max_length=512)


@router.put("/users/{user_id}/oidc-identity")
def link_oidc_identity(
    user_id: str,
    body: OidcIdentityIn,
    db: Session = Depends(get_db),
    user: m.User = Depends(require_roles(ROLE_ADMIN)),
):
    target = db.get(m.User, user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if not OIDC_CONFIGURED:
        raise HTTPException(status_code=409, detail="Configure the OIDC provider before linking an identity.")
    existing = db.query(m.User).filter(
        m.User.oidc_issuer == OIDC_ISSUER_URL,
        m.User.oidc_subject == body.subject,
        m.User.id != target.id,
    ).first()
    if existing:
        raise HTTPException(status_code=409, detail="That OIDC identity is already linked to another account.")
    target.oidc_issuer = OIDC_ISSUER_URL
    target.oidc_subject = body.subject
    target.token_version += 1
    audit(db, user, "OIDC_IDENTITY_LINKED", "user", target.username, "OIDC identity linked by an administrator.")
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="That OIDC identity is already linked to another account.") from exc
    return user_public(target, db)


@router.delete("/users/{user_id}/oidc-identity")
def unlink_oidc_identity(
    user_id: str,
    db: Session = Depends(get_db),
    user: m.User = Depends(require_roles(ROLE_ADMIN)),
):
    target = db.get(m.User, user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if not target.oidc_issuer and not target.oidc_subject:
        raise HTTPException(status_code=409, detail="User has no linked OIDC identity.")
    target.oidc_issuer = None
    target.oidc_subject = None
    target.token_version += 1
    audit(db, user, "OIDC_IDENTITY_UNLINKED", "user", target.username, "OIDC identity unlinked by an administrator.")
    db.commit()
    return user_public(target, db)


@router.patch("/users/{user_id}")
def update_user(user_id: str, body: UserPatch, db: Session = Depends(get_db), user: m.User = Depends(require_roles(ROLE_ADMIN))):
    u = db.get(m.User, user_id)
    if not u:
        raise HTTPException(status_code=404, detail="User not found.")
    data = body.model_dump(exclude_unset=True)
    if u.id == user.id and (data.get("active") is False or (data.get("role") and data["role"] != u.role)):
        raise HTTPException(status_code=409, detail="You cannot deactivate or change the role of your own account.")
    if "role" in data and data["role"] not in ROLES:
        raise HTTPException(status_code=422, detail="Unknown role.")
    changes = []
    for k, v in data.items():
        if v is None:
            continue
        if k == "password":
            u.password_hash = hash_password(v)
            changes.append("password")
        else:
            if k == "active":
                v = 1 if v else 0
            setattr(u, k, v)
            changes.append(k)
    if any(key in data for key in ("password", "role", "active")):
        u.token_version += 1
    audit(db, user, "USER_UPDATED", "user", u.username, f"Changed: {', '.join(changes) or 'nothing'}.")
    db.commit()
    return user_public(u, db)


@router.get("/roles")
def roles(user: m.User = Depends(get_current_user)):
    return {"roles": [{"id": k, "label": v["label"], "description": v["description"]} for k, v in ROLES.items()], "matrix": ROLE_MATRIX}


@router.get("/audit")
def audit_trail(limit: int = 100, action: str = "", db: Session = Depends(get_db), user: m.User = Depends(require_roles(*ADMIN_VIEW))):
    q = db.query(m.AuditLog)
    if action:
        q = q.filter(m.AuditLog.action == action)
    rows = q.order_by(m.AuditLog.at.desc()).limit(max(1, min(limit, 500))).all()
    actions = sorted({a for (a,) in db.query(m.AuditLog.action).distinct().all()})
    return {"entries": [{"id": l.id, "at": l.at, "actor_name": l.actor_name, "role": l.role, "action": l.action,
                         "entity": l.entity, "entity_id": l.entity_id, "detail": l.detail,
                         "previous_hash": l.previous_hash, "entry_hash": l.entry_hash} for l in rows], "actions": actions}


@router.get("/audit/integrity")
def audit_integrity(db: Session = Depends(get_db), user: m.User = Depends(require_roles(*ADMIN_VIEW))):
    return verify_audit_chain(db)


@router.get("/settings")
def settings(db: Session = Depends(get_db), user: m.User = Depends(require_roles(*ADMIN_VIEW))):
    rows = db.query(m.Setting).order_by(m.Setting.key).all()
    return {
        "settings": [{"key": s.key, "value": s.value, "description": s.description} for s in rows],
        "flags": {
            "demo_mode": DEMO_MODE, "flight_ops_enabled": FLIGHT_OPS_ENABLED, "real_blood_transport_enabled": REAL_BLOOD_TRANSPORT_ENABLED,
            "app_version": APP_VERSION, "db_target": DB_TARGET, "ai_advisory_only": True,
        },
        "note": "Safety flags are code constants and cannot be changed through the API or the user interface.",
    }


@router.get("/open-questions")
def open_questions(user: m.User = Depends(get_current_user)):
    return {"open_questions": OPEN_QUESTIONS, "note": "Unspecified requirements recorded for expert review. The software does not invent answers."}


@router.post("/demo-reset")
def demo_reset(db: Session = Depends(get_db), user: m.User = Depends(require_roles(ROLE_ADMIN))):
    if AUTH_MODE == "oidc":
        raise HTTPException(status_code=409, detail="Demo reset is disabled while federated sign-in is enabled.")
    result = seed_demo(db)
    u = db.query(m.User).filter(m.User.username == user.username).first()
    audit(db, u or user, "DEMO_DATA_RESET", "system", "", "Demo dataset reset by administrator.")
    db.commit()
    return {"reset": True, "summary": result, "note": "DEMO data reset. All records are demo records."}
