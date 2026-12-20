from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import datetime
from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models.entities import DeliveryRequest, Hospital
from ..schemas.common import DeliveryRequestIn, DeliveryRequestOut
from ..services.audit import log_action

router = APIRouter(prefix="/api/requests", tags=["requests"])

def _enrich(r: DeliveryRequest):
    return DeliveryRequestOut(
        id=r.id, request_code=r.request_code, requesting_hospital_id=r.requesting_hospital_id,
        source_hospital_id=r.source_hospital_id, product_type=r.product_type, blood_group=r.blood_group,
        quantity_units=r.quantity_units, priority=r.priority, status=r.status, requested_by=r.requested_by,
        needed_by=r.needed_by, notes=r.notes, created_at=r.created_at, is_demo=r.is_demo,
        requesting_hospital_name=r.requesting_hospital.name if r.requesting_hospital else None,
        source_hospital_name=r.source_hospital.name if r.source_hospital else None,
    )

@router.get("", response_model=list[DeliveryRequestOut])
def list_requests(status: str | None = None, db: Session = Depends(get_db), user=Depends(get_current_user)):
    q = db.query(DeliveryRequest)
    if status: q = q.filter(DeliveryRequest.status == status)
    return [_enrich(r) for r in q.order_by(DeliveryRequest.created_at.desc()).all()]

@router.post("", response_model=DeliveryRequestOut)
def create_request(payload: DeliveryRequestIn, db: Session = Depends(get_db), user=Depends(require_roles("admin","hospital_ops","dispatcher","clinician"))):
    code = f"DR-{datetime.utcnow().strftime('%Y%m%d')}-{db.query(DeliveryRequest).count()+1:04d}"
    r = DeliveryRequest(request_code=code, **payload.model_dump())
    db.add(r)
    log_action(db, username=user.username, action="create_delivery_request", entity_type="delivery_request", entity_id=code, details=f"{payload.product_type} x{payload.quantity_units} {payload.priority}")
    db.commit(); db.refresh(r)
    return _enrich(r)

@router.patch("/{request_id}/status", response_model=DeliveryRequestOut)
def update_status(request_id: int, status: str, db: Session = Depends(get_db), user=Depends(require_roles("admin","hospital_ops","dispatcher"))):
    r = db.query(DeliveryRequest).get(request_id)
    if not r: raise HTTPException(404, "Not found")
    r.status = status
    log_action(db, username=user.username, action="update_request_status", entity_type="delivery_request", entity_id=r.request_code, details=status)
    db.commit(); db.refresh(r)
    return _enrich(r)
