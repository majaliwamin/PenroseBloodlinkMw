from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Hospital, User
from ..security import ROLES, audit, create_token, get_current_user, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

DEMO_ORDER = ["dr.majaliwa", "dispatch", "lab.officer", "aviation", "qech.clinician", "auditor", "admin"]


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
        "role": u.role, "role_label": ROLES.get(u.role, {}).get("label", u.role),
        "hospital_id": u.hospital_id, "hospital_name": hospital_name, "initials": u.initials,
        "active": bool(u.active),
    }


@router.post("/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    u = db.query(User).filter(User.username == body.username.strip().lower()).first()
    if not u or not verify_password(body.password, u.password_hash):
        raise HTTPException(status_code=401, detail="Invalid username or password.")
    if not u.active:
        raise HTTPException(status_code=403, detail="This account is deactivated. Contact the system administrator.")
    audit(db, u, "LOGIN", "user", u.id, "User signed in.")
    db.commit()
    return {"token": create_token(u), "user": user_public(u, db)}


@router.get("/me")
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return user_public(user, db)


@router.get("/demo-accounts")
def demo_accounts(db: Session = Depends(get_db)):
    """DEMO login helpers shown on the sign-in page. Passwords are demo-only."""
    users = {u.username: u for u in db.query(User).all()}
    out = []
    for name in DEMO_ORDER:
        u = users.get(name)
        if u and u.active:
            out.append({**user_public(u, db), "demo_password": "demo1234"})
    return out
