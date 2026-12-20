from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import get_current_user, require_roles
from ..models.entities import BloodUnit, Hospital
from ..schemas.common import BloodUnitIn, BloodUnitOut
from ..services.audit import log_action

router = APIRouter(prefix="/api/inventory", tags=["inventory"])

@router.get("/units", response_model=list[BloodUnitOut])
def list_units(product_type: str | None = None, status: str | None = None, db: Session = Depends(get_db), user=Depends(get_current_user)):
    q = db.query(BloodUnit)
    if product_type: q = q.filter(BloodUnit.product_type == product_type)
    if status: q = q.filter(BloodUnit.status == status)
    return q.order_by(BloodUnit.id.desc()).all()

@router.post("/units", response_model=BloodUnitOut)
def create_unit(payload: BloodUnitIn, db: Session = Depends(get_db), user=Depends(require_roles("admin","hospital_ops","dispatcher"))):
    if db.query(BloodUnit).filter(BloodUnit.unit_code == payload.unit_code).first():
        raise HTTPException(400, "Unit code already exists")
    unit = BloodUnit(**payload.model_dump())
    db.add(unit)
    log_action(db, username=user.username, action="create_blood_unit", entity_type="blood_unit", entity_id=payload.unit_code, details=f"{payload.product_type} {payload.blood_group}")
    db.commit(); db.refresh(unit)
    return unit

@router.put("/units/{unit_id}", response_model=BloodUnitOut)
def update_unit(unit_id: int, payload: BloodUnitIn, db: Session = Depends(get_db), user=Depends(require_roles("admin","hospital_ops","dispatcher"))):
    unit = db.query(BloodUnit).get(unit_id)
    if not unit: raise HTTPException(404, "Not found")
    for k,v in payload.model_dump().items(): setattr(unit, k, v)
    log_action(db, username=user.username, action="update_blood_unit", entity_type="blood_unit", entity_id=unit.unit_code)
    db.commit(); db.refresh(unit)
    return unit

@router.get("/summary")
def inventory_summary(db: Session = Depends(get_db), user=Depends(get_current_user)):
    rows = []
    labels = {"PRBC":"Packed Red Cells (PRBC)","PLATELETS":"Platelets","PLASMA":"Plasma","WHOLE_BLOOD":"Whole Blood"}
    for p, label in labels.items():
        total = db.query(BloodUnit).filter(BloodUnit.product_type==p).count()
        available = db.query(BloodUnit).filter(BloodUnit.product_type==p, BloodUnit.status=="available").count()
        reserved = db.query(BloodUnit).filter(BloodUnit.product_type==p, BloodUnit.status=="reserved").count()
        in_transit = db.query(BloodUnit).filter(BloodUnit.product_type==p, BloodUnit.status=="in_transit").count()
        rows.append({"product_type":p,"label":label,"total":total,"available":available,"reserved":reserved,"in_transit":in_transit,"status":"Good" if available>3 else ("Low" if available>0 else "Critical")})
    return {"items": rows, "is_demo": True}
