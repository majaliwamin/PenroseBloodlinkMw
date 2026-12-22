import hashlib
import hmac
import secrets
import time

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse, Response
from authlib.integrations.starlette_client import OAuth
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..config import (
    AUTH_MODE, LOGIN_RATE_LIMIT_ATTEMPTS, LOGIN_RATE_LIMIT_WINDOW_SECONDS, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET,
    OIDC_CONFIGURED, OIDC_COOKIE_SECURE, OIDC_ISSUER_URL, OIDC_REDIRECT_URI, SECRET_KEY, TOKEN_TTL_SECONDS,
)
from ..database import get_db
from ..models import Hospital, User
from ..security import ROLES, audit, create_token, get_current_user, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])
oauth = OAuth()
if OIDC_CONFIGURED:
    oauth.register(
        name="bloodlink_oidc",
        client_id=OIDC_CLIENT_ID,
        client_secret=OIDC_CLIENT_SECRET,
        server_metadata_url=f"{OIDC_ISSUER_URL}/.well-known/openid-configuration",
        client_kwargs={"scope": "openid", "code_challenge_method": "S256"},
    )

DEMO_ORDER = ["dr.majaliwa", "dispatch", "lab.officer", "aviation", "qech.clinician", "auditor", "admin"]


def _ip_fingerprint(ip: str) -> str:
    return hmac.new(SECRET_KEY.encode(), ip.encode(), hashlib.sha256).hexdigest()


def _account_fingerprint(username: str) -> str:
    """Throttle failed attempts against one account from many addresses."""
    material = b"account:" + username.strip().lower().encode()
    return hmac.new(SECRET_KEY.encode(), material, hashlib.sha256).hexdigest()


def _attempt_count(db: Session, fingerprint: str, now: float) -> int:
    row = db.execute(
        text("SELECT window_started, attempts FROM login_attempts WHERE ip_fingerprint = :fp"),
        {"fp": fingerprint},
    ).first()
    if not row or now - row.window_started >= LOGIN_RATE_LIMIT_WINDOW_SECONDS:
        return 0
    return row.attempts


def _record_failed_login(db: Session, fingerprint: str, now: float) -> int:
    result = db.execute(text("""
        INSERT INTO login_attempts (ip_fingerprint, window_started, attempts)
        VALUES (:fp, :now, 1)
        ON CONFLICT (ip_fingerprint) DO UPDATE SET
          attempts = CASE
            WHEN login_attempts.window_started <= :cutoff THEN 1
            ELSE login_attempts.attempts + 1
          END,
          window_started = CASE
            WHEN login_attempts.window_started <= :cutoff THEN :now
            ELSE login_attempts.window_started
          END
        RETURNING attempts
    """), {
        "fp": fingerprint, "now": now,
        "cutoff": now - LOGIN_RATE_LIMIT_WINDOW_SECONDS,
    })
    attempts = result.scalar_one()
    db.commit()
    return attempts


def _clear_failed_logins(db: Session, fingerprint: str) -> None:
    db.execute(text("DELETE FROM login_attempts WHERE ip_fingerprint = :fp"), {"fp": fingerprint})


class LoginIn(BaseModel):
    username: str
    password: str


def user_public(u: User, db: Session | None = None) -> dict:
    hospital_name = ""
    if u.hospital_id and db is not None:
        h = db.get(Hospital, u.hospital_id)
        hospital_name = h.name if h else ""
    return {
        "id": u.id, "username": u.username, "display_name": u.display_name, "title": u.title,
        "role": u.role, "role_label": ("Public DEMO · Read-only" if AUTH_MODE == "public_demo" else
                       "Development Mode · Synthetic Admin" if AUTH_MODE == "development" else
                       ROLES.get(u.role, {}).get("label", u.role)),
        "hospital_id": u.hospital_id, "hospital_name": hospital_name, "initials": u.initials,
        "active": bool(u.active), "oidc_linked": bool(u.oidc_issuer and u.oidc_subject),
    }


@router.post("/login")
def login(body: LoginIn, request: Request, db: Session = Depends(get_db)):
    if AUTH_MODE != "local":
        raise HTTPException(status_code=403, detail="Password sign-in is disabled in this mode.")
    ip = request.client.host if request.client else "unknown"
    fingerprints = (_ip_fingerprint(ip), _account_fingerprint(body.username))
    now = time.time()
    if any(_attempt_count(db, fingerprint, now) >= LOGIN_RATE_LIMIT_ATTEMPTS for fingerprint in fingerprints):
        raise HTTPException(status_code=429, detail="Too many failed login attempts. Try again later.")
    u = db.query(User).filter(User.username == body.username.strip().lower()).first()
    if not u or not verify_password(body.password, u.password_hash):
        for fingerprint in fingerprints:
            _record_failed_login(db, fingerprint, now)
        raise HTTPException(status_code=401, detail="Invalid username or password.")
    if not u.active:
        raise HTTPException(status_code=403, detail="This account is deactivated. Contact the system administrator.")
    for fingerprint in fingerprints:
        _clear_failed_logins(db, fingerprint)
    audit(db, u, "LOGIN", "user", u.id, "User signed in.")
    db.commit()
    return {"token": create_token(u), "user": user_public(u, db)}


@router.post("/logout")
def logout(response: Response, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    user.token_version += 1
    audit(db, user, "LOGOUT", "user", user.id, "All active sessions revoked by logout.")
    db.commit()
    response.delete_cookie("blmw_session", path="/api")
    response.delete_cookie("blmw_csrf", path="/")
    return {"logged_out": True}


@router.get("/me")
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return user_public(user, db)


@router.get("/demo-accounts")
def demo_accounts(db: Session = Depends(get_db)):
    """DEMO login helpers shown on the sign-in page. Passwords are demo-only."""
    if AUTH_MODE != "local":
        raise HTTPException(status_code=404, detail="Not found.")
    users = {u.username: u for u in db.query(User).all()}
    out = []
    for name in DEMO_ORDER:
        u = users.get(name)
        if u and u.active:
            out.append({**user_public(u, db), "demo_password": "demo1234"})
    return out


@router.get("/options")
def auth_options():
    return {
        "auth_mode": AUTH_MODE,
        "oidc_login_enabled": AUTH_MODE == "oidc" and OIDC_CONFIGURED,
        "oidc_configured": OIDC_CONFIGURED,
    }


@router.get("/oidc/login", include_in_schema=False)
async def oidc_login(request: Request):
    if AUTH_MODE != "oidc" or not OIDC_CONFIGURED:
        raise HTTPException(status_code=404, detail="OIDC sign-in is not configured.")
    return await oauth.bloodlink_oidc.authorize_redirect(request, OIDC_REDIRECT_URI)


@router.get("/oidc/callback", include_in_schema=False)
async def oidc_callback(request: Request, db: Session = Depends(get_db)):
    if AUTH_MODE != "oidc" or not OIDC_CONFIGURED:
        raise HTTPException(status_code=404, detail="OIDC sign-in is not configured.")
    token = await oauth.bloodlink_oidc.authorize_access_token(request)
    profile = token.get("userinfo")
    subject = profile.get("sub") if isinstance(profile, dict) else None
    if not isinstance(subject, str) or not subject:
        raise HTTPException(status_code=401, detail="The identity provider did not return a valid subject.")
    user = db.query(User).filter(
        User.oidc_issuer == OIDC_ISSUER_URL,
        User.oidc_subject == subject,
    ).first()
    if not user or not user.active:
        raise HTTPException(status_code=403, detail="This identity is not linked to an active account. Contact the system administrator.")
    audit(db, user, "LOGIN", "user", user.id, "User signed in through the configured OIDC provider.")
    db.commit()
    response = RedirectResponse("/", status_code=303)
    csrf_token = secrets.token_urlsafe(32)
    response.set_cookie(
        "blmw_session", create_token(user), max_age=TOKEN_TTL_SECONDS, httponly=True,
        secure=OIDC_COOKIE_SECURE, samesite="lax", path="/api",
    )
    response.set_cookie(
        "blmw_csrf", csrf_token, max_age=TOKEN_TTL_SECONDS, httponly=False,
        secure=OIDC_COOKIE_SECURE, samesite="lax", path="/",
    )
    return response
