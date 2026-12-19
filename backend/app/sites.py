"""Fixed sites (blood bank origins) and helpers to resolve any site by id.

map_x / map_y are normalised positions (0..1) on the illustrative demo map only. They are not
geographic coordinates. lat / lng hold demo geographic coordinates for GPS adapter integration.
"""
from sqlalchemy.orm import Session

from .models import Hospital

ORIGINS: dict[str, dict] = {
    "BANK-BT": {
        "id": "BANK-BT", "name": "Blood Bank (Blantyre)", "type": "BLOOD_BANK",
        "lat": -15.786, "lng": 35.006, "map_x": 0.17, "map_y": 0.80,
    },
    "ORG-MUST": {
        "id": "ORG-MUST", "name": "MUST Teaching Hospital Blood Bank", "type": "BLOOD_BANK",
        "lat": -15.820, "lng": 35.050, "map_x": 0.30, "map_y": 0.64,
    },
}

HOME_BASE = ORIGINS["BANK-BT"]

# Short labels used in compact tables (for example the dashboard Recent Missions list).
SHORT_NAMES = {
    "BANK-BT": "Blood Bank", "ORG-MUST": "MUST", "HOSP-QECH": "QECH", "HOSP-CHIR": "Chiradzulu",
    "HOSP-MZR": "Mzuzu", "HOSP-NDI": "Ndirande", "HOSP-ZOM": "Zomba", "HOSP-THY": "Thyolo",
}


def get_site_short(db: Session, site_id: str, fallback: str = "") -> str:
    if site_id in SHORT_NAMES:
        return SHORT_NAMES[site_id]
    h = db.get(Hospital, site_id) if site_id else None
    if h:
        return getattr(h, "code", "") or h.name
    return fallback or site_id


def hospital_site(h: Hospital) -> dict:
    return {
        "id": h.id, "name": h.name, "type": "HOSPITAL",
        "lat": h.lat, "lng": h.lng, "map_x": h.map_x, "map_y": h.map_y,
    }


def get_site(db: Session, site_id: str) -> dict | None:
    if not site_id:
        return None
    if site_id in ORIGINS:
        return dict(ORIGINS[site_id])
    h = db.get(Hospital, site_id)
    return hospital_site(h) if h else None


def get_site_name(db: Session, site_id: str, fallback: str = "") -> str:
    site = get_site(db, site_id)
    return site["name"] if site else (fallback or site_id)
