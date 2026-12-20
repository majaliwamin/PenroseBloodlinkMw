from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models.entities import User
from ..schemas.common import UserOut
from ..config import settings

router = APIRouter(prefix="/api/admin", tags=["admin"])

@router.get("/users", response_model=list[UserOut])
def users(db: Session = Depends(get_db), user=Depends(require_roles("admin"))):
    return db.query(User).order_by(User.id).all()

@router.get("/config")
def config(user=Depends(require_roles("admin"))):
    return {
        "app_name": settings.app_name,
        "version": settings.app_version,
        "demo_mode": settings.demo_mode,
        "real_dispatch_enabled": False,
        "real_blood_transport_enabled": False,
        "aircraft_integration_mode": "supervisory_only",
        "ai_mode": "advisory_only",
        "database": settings.database_url.split(":",1)[0],
    }
