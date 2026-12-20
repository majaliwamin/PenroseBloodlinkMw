from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from .models.entities import User, Hospital, BloodUnit, Aircraft, ColdChainCompartment, TemperatureReading, Mission, Alert, DeliveryRequest, AuditLog
from .security import hash_password

def seed(db: Session):
    if db.query(User).first():
        return

    # Users
    users = [
        User(username="dr.majaliwa", full_name="Dr. Majaliwa", role="hospital_ops", hospital="MUST Teaching Hospital", password_hash=hash_password("demo1234")),
        User(username="admin", full_name="System Administrator", role="admin", hospital="Penrose BloodlinkMw", password_hash=hash_password("admin1234")),
        User(username="dispatcher", full_name="Dispatch Officer", role="dispatcher", hospital="Blood Bank", password_hash=hash_password("demo1234")),
        User(username="aviation", full_name="Aviation Supervisor", role="aviation_supervisor", hospital="Operations", password_hash=hash_password("demo1234")),
    ]
    db.add_all(users)

    # Hospitals (Malawi, DEMO)
    hospitals = [
        Hospital(name="MUST Teaching Hospital", district="Thyolo", region="Southern", latitude=-15.9026, longitude=35.2169, contact_person="Dr. Majaliwa", contact_phone="+265-000-0001", connected=True, is_demo=True),
        Hospital(name="Queen Elizabeth Central Hospital", district="Blantyre", region="Southern", latitude=-15.8019, longitude=35.0214, contact_person="Blood Bank Lead", contact_phone="+265-000-0002", connected=True, is_demo=True),
        Hospital(name="Mzuzu Central Hospital", district="Mzuzu", region="Northern", latitude=-11.4656, longitude=34.0207, contact_person="Lab Coordinator", contact_phone="+265-000-0003", connected=True, is_demo=True),
        Hospital(name="Chiradzulu District Hospital", district="Chiradzulu", region="Southern", latitude=-15.6746, longitude=35.1407, contact_person="Matron", contact_phone="+265-000-0004", connected=True, is_demo=True),
        Hospital(name="Ndirande Health Centre", district="Blantyre", region="Southern", latitude=-15.7769, longitude=35.0503, contact_person="Facility In-Charge", contact_phone="+265-000-0005", connected=True, is_demo=True),
        Hospital(name="Blood Bank (Central)", district="Blantyre", region="Southern", latitude=-15.7861, longitude=35.0058, contact_person="Blood Bank Manager", contact_phone="+265-000-0006", connected=True, is_demo=True),
    ]
    db.add_all(hospitals)
    db.flush()
    hosp = {h.name: h for h in hospitals}

    # Blood units (DEMO) - totals chosen to match reference dashboard feel
    # Reference shows: 24 units total KPI, table PRBC 14, Platelets 8, Plasma 12, Whole Blood 6.
    # We seed the table values as available stock (coherent within inventory module) and keep KPI as total available.
    now = datetime.utcnow()
    def add_units(product, count, group="O+", days=20):
        for i in range(count):
            db.add(BloodUnit(
                unit_code=f"DEMO-{product}-{i+1:03d}",
                product_type=product,
                blood_group=group,
                rh="+" if "+" in group else "-",
                volume_ml=450 if product != "PLATELETS" else 250,
                status="available",
                hospital_id=hosp["Blood Bank (Central)"].id,
                collected_at=now - timedelta(days=2),
                expires_at=now + timedelta(days=days-i),
                is_demo=True,
                notes="DEMO RECORD - not real blood inventory"
            ))
    add_units("PRBC", 14, "O+", 25)
    add_units("PLATELETS", 8, "A+", 5)
    add_units("PLASMA", 12, "AB+", 180)
    add_units("WHOLE_BLOOD", 6, "B+", 21)
    # a couple of non-available for realism
    db.add(BloodUnit(unit_code="DEMO-PRBC-015", product_type="PRBC", blood_group="O-", status="reserved", hospital_id=hosp["Blood Bank (Central)"].id, collected_at=now-timedelta(days=1), expires_at=now+timedelta(days=20), is_demo=True, notes="DEMO reserved"))
    db.add(BloodUnit(unit_code="DEMO-PLATELETS-009", product_type="PLATELETS", blood_group="A+", volume_ml=250, status="in_transit", hospital_id=hosp["Blood Bank (Central)"].id, collected_at=now-timedelta(days=1), expires_at=now+timedelta(days=3), is_demo=True, notes="DEMO in transit"))

    # Aircraft (2 drones as reference)
    a1 = Aircraft(registration="PB-001", model="Bloodlink Carrier Mk1 (DEMO)", manufacturer="Unspecified (adapter-ready)", status="in_flight", battery_percent=72.0, max_payload_kg=5.0, home_base="Blood Bank (Central)", is_demo=True, notes="DEMO aircraft record")
    a2 = Aircraft(registration="PB-002", model="Bloodlink Carrier Mk1 (DEMO)", manufacturer="Unspecified (adapter-ready)", status="available", battery_percent=34.0, max_payload_kg=5.0, home_base="Blood Bank (Central)", is_demo=True, notes="DEMO aircraft record; battery low for dispatch")
    db.add_all([a1, a2])
    db.flush()

    # Compartments (2 per aircraft, independent)
    def add_comps(aircraft, rbc_temp, plt_temp):
        db.add_all([
            ColdChainCompartment(aircraft_id=aircraft.id, compartment_number=1, name="RBC Compartment", product_type="PRBC", sensor_id=f"{aircraft.registration}-S1-RBC", target_min_c=2.0, target_max_c=10.0, current_temp_c=rbc_temp, status="normal" if 2<=rbc_temp<=10 else "breach", last_reading_at=now - timedelta(minutes=2), is_demo=True),
            ColdChainCompartment(aircraft_id=aircraft.id, compartment_number=2, name="Platelet Compartment", product_type="PLATELETS", sensor_id=f"{aircraft.registration}-S2-PLT", target_min_c=20.0, target_max_c=24.0, current_temp_c=plt_temp, status="normal" if 20<=plt_temp<=24 else "breach", last_reading_at=now - timedelta(minutes=2), is_demo=True),
        ])
    add_comps(a1, 4.1, 22.8)  # matches reference
    add_comps(a2, 5.2, 22.1)
    db.flush()

    # Temperature history (demo)
    comps = db.query(ColdChainCompartment).filter(ColdChainCompartment.aircraft_id==a1.id).all()
    for c in comps:
        base = c.current_temp_c or 5.0
        for i in range(12):
            db.add(TemperatureReading(compartment_id=c.id, sensor_id=c.sensor_id, temperature_c=round(base + (i%3-1)*0.2,1), recorded_at=now - timedelta(minutes=5*(12-i)), is_demo=True))

    # Requests
    dr1 = DeliveryRequest(request_code="DR-20261201-0001", requesting_hospital_id=hosp["Queen Elizabeth Central Hospital"].id, source_hospital_id=hosp["Blood Bank (Central)"].id, product_type="PRBC", blood_group="O+", quantity_units=2, priority="urgent", status="assigned", requested_by="QECH Blood Bank", needed_by=now + timedelta(hours=2), notes="DEMO request", is_demo=True, created_at=now - timedelta(minutes=30))
    dr2 = DeliveryRequest(request_code="DR-20261201-0002", requesting_hospital_id=hosp["Chiradzulu District Hospital"].id, source_hospital_id=hosp["MUST Teaching Hospital"].id, product_type="PLATELETS", blood_group="A+", quantity_units=1, priority="routine", status="pending", requested_by="Chiradzulu Lab", needed_by=now + timedelta(hours=6), notes="DEMO request", is_demo=True, created_at=now - timedelta(minutes=18))
    db.add_all([dr1, dr2])
    db.flush()

    # Missions (recent as reference)
    missions = [
        Mission(mission_code="PB-104", aircraft_id=a1.id, request_id=dr1.id, origin_name="Blood Bank (Central)", destination_name="Queen Elizabeth Central Hospital", status="in_progress", priority="urgent", distance_km=8.6, eta_minutes=12, launched_at=now - timedelta(minutes=18), payload_description="2x PRBC units (DEMO)", is_demo=True, created_at=now - timedelta(minutes=18)),
        Mission(mission_code="PB-103", aircraft_id=a2.id, request_id=None, origin_name="MUST Teaching Hospital", destination_name="Chiradzulu District Hospital", status="completed", priority="routine", distance_km=22.4, eta_minutes=0, launched_at=now - timedelta(hours=2), completed_at=now - timedelta(hours=1, minutes=20), payload_description="1x Platelets (DEMO)", is_demo=True, created_at=now - timedelta(hours=2)),
        Mission(mission_code="PB-102", aircraft_id=a2.id, request_id=None, origin_name="Blood Bank (Central)", destination_name="Mzuzu Central Hospital", status="completed", priority="routine", distance_km=280.0, eta_minutes=0, launched_at=now - timedelta(days=1, hours=3), completed_at=now - timedelta(days=1, hours=1), payload_description="Plasma (DEMO)", is_demo=True, created_at=now - timedelta(days=1, hours=3)),
        Mission(mission_code="PB-101", aircraft_id=a1.id, request_id=None, origin_name="MUST Teaching Hospital", destination_name="Ndirande Health Centre", status="completed", priority="routine", distance_km=18.0, eta_minutes=0, launched_at=now - timedelta(days=1, hours=5), completed_at=now - timedelta(days=1, hours=4, minutes=30), payload_description="Whole blood (DEMO)", is_demo=True, created_at=now - timedelta(days=1, hours=5)),
        Mission(mission_code="PB-100", aircraft_id=a1.id, request_id=None, origin_name="Blood Bank (Central)", destination_name="MUST Teaching Hospital", status="completed", priority="urgent", distance_km=24.0, eta_minutes=0, launched_at=now - timedelta(days=2), completed_at=now - timedelta(days=2, minutes=-35), payload_description="PRBC (DEMO)", is_demo=True, created_at=now - timedelta(days=2)),
    ]
    db.add_all(missions)

    # Alerts (matching reference tone)
    alerts = [
        Alert(severity="warning", category="aircraft", title="Battery low - Drone PB-002", message="PB-002 battery at 34%. Charging recommended before next dispatch. [DEMO]", source="aircraft-monitor", status="open", created_at=now - timedelta(minutes=10), is_demo=True),
        Alert(severity="info", category="mission", title="Mission PB-104 in progress", message="Mission PB-104 en route to Queen Elizabeth Central Hospital. ETA 12 min. [DEMO]", source="mission-control", status="open", created_at=now - timedelta(minutes=12), is_demo=True),
        Alert(severity="info", category="cold_chain", title="Temperature normal - PB-001", message="PB-001 compartments within approved ranges (RBC 4.1°C, Platelets 22.8°C). [DEMO]", source="cold-chain-monitor", status="open", created_at=now - timedelta(minutes=14), is_demo=True),
        Alert(severity="info", category="request", title="New delivery request from Queen Elizabeth Central Hospital", message="Urgent PRBC request (2 units, O+) received from QECH. [DEMO]", source="requests", status="open", created_at=now - timedelta(minutes=18), is_demo=True),
    ]
    db.add_all(alerts)

    # Audit
    db.add(AuditLog(username="system", action="seed_demo_data", entity_type="system", entity_id="demo", details="Demo dataset seeded for Penrose BloodlinkMw foundation", is_demo=True))
    db.commit()
