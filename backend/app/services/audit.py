from sqlalchemy.orm import Session
from ..models.entities import AuditLog

def log_action(db: Session, *, username: str, action: str, entity_type: str = "", entity_id: str = "", details: str = "", is_demo: bool = True):
    db.add(AuditLog(username=username, action=action, entity_type=entity_type, entity_id=str(entity_id), details=details, is_demo=is_demo))
