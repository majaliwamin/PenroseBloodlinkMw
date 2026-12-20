from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from ..database import get_db
from ..deps import get_current_user
from ..models.entities import Mission, Aircraft, Hospital

router = APIRouter(prefix="/api/tracking", tags=["tracking"])

# Demo geodata (Malawi) - labelled demo only
DEMO_POINTS = {
    "Blood Bank": (-15.7861, 35.0058),
    "MUST Teaching Hospital": (-15.9026, 35.2169),
    "Queen Elizabeth Central Hospital": (-15.8019, 35.0214),
    "Mzuzu Central Hospital": (-11.4656, 34.0207),
    "Chiradzulu District Hospital": (-15.6746, 35.1407),
    "Ndirande Health Centre": (-15.7769, 35.0503),
}

@router.get("/live")
def live(db: Session = Depends(get_db), user=Depends(get_current_user)):
    active = db.query(Mission).filter(Mission.status == "in_progress").order_by(Mission.created_at.desc()).all()
    missions = []
    for m in active:
        o = DEMO_POINTS.get(m.origin_name, (-15.79, 35.01))
        d = DEMO_POINTS.get(m.destination_name, (-15.80, 35.02))
        # fake progress for demo display
        progress = 0.62
        lat = o[0] + (d[0]-o[0]) * progress
        lng = o[1] + (d[1]-o[1]) * progress
        missions.append({
            "mission_code": m.mission_code,
            "aircraft_registration": m.aircraft.registration if m.aircraft else None,
            "origin": {"name": m.origin_name, "lat": o[0], "lng": o[1]},
            "destination": {"name": m.destination_name, "lat": d[0], "lng": d[1]},
            "position": {"lat": lat, "lng": lng},
            "eta_minutes": m.eta_minutes,
            "distance_km": m.distance_km,
            "status": m.status,
            "is_demo": True,
        })
    hospitals = []
    for h in db.query(Hospital).all():
        hospitals.append({"id": h.id, "name": h.name, "lat": h.latitude, "lng": h.longitude, "connected": h.connected, "is_demo": h.is_demo})
    return {"missions": missions, "hospitals": hospitals, "is_demo": True, "notice": "DEMO TRACKING DATA - not real aircraft telemetry"}
