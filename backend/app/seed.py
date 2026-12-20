"""DEMO dataset for Penrose BloodlinkMw.

Every record created here is DEMO data. No real aircraft, temperatures, blood inventory or
hospital partnership is represented. Values reproduce the reference dashboard where possible and
are internally consistent (see docs/DATA_MODEL.md for the KPI definitions).
"""
import json
from datetime import timedelta

from sqlalchemy import delete
from sqlalchemy.orm import Session

from . import models as m
from .config import APP_VERSION, DB_TARGET, DEMO_MODE, DEMO_PASSWORD, FLIGHT_OPS_ENABLED, REAL_BLOOD_TRANSPORT_ENABLED
from .security import (
    ROLE_ADMIN, ROLE_AVIATION_OPERATOR, ROLE_BLOOD_BANK_OFFICER, ROLE_CONTROL_DIRECTOR, ROLE_DISPATCHER,
    ROLE_AUDITOR, ROLE_HOSPITAL_CLINICIAN, add_alert, audit, hash_password,
)
from .services.tracking import route_geometry
from .utils import ago, iso, new_id, utcnow

PRODUCT_SHELF_DAYS = {"PRBC": 35, "PLATELETS": 5, "PLASMA": 365, "WHOLE_BLOOD": 35}
PRODUCT_PREFIX = {"PRBC": "PRBC", "PLATELETS": "PLT", "PLASMA": "PLS", "WHOLE_BLOOD": "WB"}
PRODUCT_VOLUME = {"PRBC": 300, "PLATELETS": 250, "PLASMA": 220, "WHOLE_BLOOD": 450}
GROUPS = {
    "PRBC": ["O+", "A+", "B+", "O-", "A+", "AB+", "O+", "B+", "A-", "O+", "B+", "A+", "O+", "AB+", "O-"],
    "PLATELETS": ["O+", "A+", "B+", "A+", "O+", "AB+", "B+"],
    "PLASMA": ["A+", "O+", "B+", "AB+", "A-", "O+", "A+", "B+", "O+", "A+", "AB+", "O+"],
    "WHOLE_BLOOD": ["O+", "A+", "B+", "O-", "A+", "O+"],
}
ALL_TABLES = [
    m.AiAcknowledgement, m.AuditLog, m.LoginAttempt, m.Alert, m.MissionEvent, m.MissionUnit, m.Mission, m.CompartmentReading,
    m.Compartment, m.Aircraft, m.DeliveryRequest, m.UnitEvent, m.BloodUnit, m.Hospital, m.User, m.Setting,
]


def wipe(db: Session) -> None:
    for table in ALL_TABLES:
        db.execute(delete(table))
    chain_state = db.get(m.AuditChainState, 1)
    if chain_state:
        chain_state.last_hash = ""
    db.flush()


def seed_demo(db: Session) -> dict:
    wipe(db)
    now = utcnow()
    pw_hash = hash_password(DEMO_PASSWORD)

    # ------------------------------------------------------------------ users
    user_rows = [
        ("dr.majaliwa", "Dr. Majaliwa", "Blood Logistics Control Centre Lead", ROLE_CONTROL_DIRECTOR, None, "DM"),
        ("dispatch", "Grace Phiri", "Flight Dispatcher", ROLE_DISPATCHER, None, "GP"),
        ("lab.officer", "Dr. Thoko Banda", "Transfusion Medicine Officer", ROLE_BLOOD_BANK_OFFICER, None, "TB"),
        ("aviation", "Kondwani Mbewe", "Aviation Operator", ROLE_AVIATION_OPERATOR, None, "KM"),
        ("qech.clinician", "Dr. Ruth Kachala", "Clinician, QECH", ROLE_HOSPITAL_CLINICIAN, "HOSP-QECH", "RK"),
        ("auditor", "Sam Nkhoma", "Internal Auditor", ROLE_AUDITOR, None, "SN"),
        ("admin", "System Administrator", "System Administration", ROLE_ADMIN, None, "SA"),
    ]
    users: dict[str, m.User] = {}
    for username, name, title, role, hosp, initials in user_rows:
        u = m.User(id=new_id("usr"), username=username, display_name=name, title=title, role=role,
                   hospital_id=hosp, password_hash=pw_hash, active=1, initials=initials, created_at=iso(now - timedelta(days=30)))
        users[username] = u
        db.add(u)

    # ------------------------------------------------------------------ hospitals
    hosp_rows = [
        ("HOSP-QECH", "QECH", "Queen Elizabeth Central Hospital", "Blantyre", "Tertiary referral hospital",
         "Dr. Ruth Kachala", "+265 1 873 444", "bloodbank@qech.example.mw", -15.804, 35.021, 0.80, 0.20, 1,
         "Blood bank fridge 2–6 °C and platelet agitator (demo)", "Surgery, haematology, maternity, trauma, paediatrics"),
        ("HOSP-CHIR", "CHIR", "Chiradzulu District Hospital", "Chiradzulu", "District hospital",
         "Matron L. Moyo", "+265 1 234 118", "reception@chiradzulu.example.mw", -15.700, 35.183, 0.90, 0.66, 1,
         "Blood bank fridge (demo)", "Maternity, surgery, general medicine"),
        ("HOSP-MZR", "MZR", "Mzuzu Central Hospital", "Mzuzu", "Central hospital",
         "Dr. K. Nyirenda", "+265 1 312 555", "bloodbank@mzuzu.example.mw", -11.450, 34.020, 0.55, 0.07, 1,
         "Blood bank fridge (demo)", "Surgery, maternity, oncology, referral"),
        ("HOSP-NDI", "NDI", "Ndirande Health Centre", "Blantyre", "Primary health centre",
         "Sister P. Juma", "+265 1 871 020", "ndirande@health.example.mw", -15.770, 35.050, 0.35, 0.90, 0,
         "Small fridge — confirm capacity before storing blood overnight", "Maternity, antenatal care, outpatients"),
        ("HOSP-ZOM", "ZOM", "Zomba Central Hospital", "Zomba", "Central hospital",
         "Dr. T. Chirwa", "+265 1 525 233", "bloodbank@zomba.example.mw", -15.386, 35.333, 0.93, 0.42, 1,
         "Blood bank fridge (demo)", "Surgery, maternity, paediatrics"),
        ("HOSP-THY", "THY", "Thyolo District Hospital", "Thyolo", "District hospital",
         "Dr. M. Banda", "+265 1 233 410", "reception@thyolo.example.mw", -16.070, 35.140, 0.60, 0.78, 1,
         "Blood bank fridge (demo)", "Maternity, surgery, general medicine"),
    ]
    hospitals: dict[str, m.Hospital] = {}
    for (hid, code, name, district, level, contact, phone, email, lat, lng, mx, my, cold, cold_note, services) in hosp_rows:
        h = m.Hospital(id=hid, code=code, name=name, district=district, level=level, contact_name=contact, phone=phone,
                       email=email, lat=lat, lng=lng, map_x=mx, map_y=my, has_cold_storage=cold, cold_storage_note=cold_note,
                       services=services, connected=1, registered_at=iso(now - timedelta(days=60)))
        hospitals[hid] = h
        db.add(h)
    db.flush()

    # ------------------------------------------------------------------ blood units
    counters: dict[str, int] = {}
    units: dict[str, m.BloodUnit] = {}

    def add_unit(product, *, status="AVAILABLE", loc_type="BANK", loc_id="BANK-BT", loc_name="Blood Bank (Blantyre)",
                 days_to_expiry=20.0, created_hours_ago=None, note=""):
        n = counters.get(product, 0) + 1
        counters[product] = n
        exp = now + timedelta(days=days_to_expiry)
        collected = exp - timedelta(days=PRODUCT_SHELF_DAYS[product])
        created = iso(now - timedelta(hours=created_hours_ago)) if created_hours_ago is not None else iso(collected)
        code = f"{PRODUCT_PREFIX[product]}-{now:%y%m}-{n:03d}"
        u = m.BloodUnit(
            id=new_id("unit"), unit_code=code, product=product, blood_group=GROUPS[product][(n - 1) % len(GROUPS[product])],
            volume_ml=PRODUCT_VOLUME[product], collected_at=iso(collected), expires_at=iso(exp), status=status,
            location_type=loc_type, location_id=loc_id, location_name=loc_name, created_at=created, note=note,
            screening_status="PASS", quality_control_status="PASS", release_status="RELEASED",
            released_by="DEMO SEED", released_at=created,
        )
        units[code] = u
        db.add(u)
        db.add(m.UnitEvent(id=new_id("uev"), unit_id=u.id, at=created, event_type="REGISTERED", actor="Dr. Thoko Banda",
                           location="Blood Bank (Blantyre)", note="Unit registered into the DEMO blood bank inventory."))
        return u

    def hospital_unit(product, hid, **kw):
        h = hospitals[hid]
        return add_unit(product, status="AVAILABLE", loc_type="HOSPITAL", loc_id=hid, loc_name=h.name, **kw)

    # ---- PRBC: 14 available (bank 9, QECH 3, Chiradzulu 1, Ndirande 1)
    prbc_bank = [
        add_unit("PRBC", days_to_expiry=28, created_hours_ago=2),   # +2 since yesterday (within 24 h)
        add_unit("PRBC", days_to_expiry=24, created_hours_ago=5),   # +2 since yesterday (within 24 h)
        add_unit("PRBC", days_to_expiry=3),                         # expiry risk
        add_unit("PRBC", days_to_expiry=2),                         # expiry risk
    ] + [add_unit("PRBC", days_to_expiry=12 + i * 3) for i in range(5)]
    for _ in range(3):
        hospital_unit("PRBC", "HOSP-QECH")
    hospital_unit("PRBC", "HOSP-CHIR", days_to_expiry=19)
    hospital_unit("PRBC", "HOSP-NDI", days_to_expiry=16)

    # ---- PLATELETS: 8 available (bank 4, QECH 2, Zomba 1, Thyolo 1)
    plt_bank = [
        add_unit("PLATELETS", days_to_expiry=1.2, created_hours_ago=37),   # expiry risk (HIGH)
        add_unit("PLATELETS", days_to_expiry=3.4, created_hours_ago=36),
        add_unit("PLATELETS", days_to_expiry=4.1, created_hours_ago=34),
        add_unit("PLATELETS", days_to_expiry=4.7, created_hours_ago=30),
    ]
    hospital_unit("PLATELETS", "HOSP-QECH", days_to_expiry=3.2)
    hospital_unit("PLATELETS", "HOSP-QECH", days_to_expiry=4.4)
    hospital_unit("PLATELETS", "HOSP-ZOM", days_to_expiry=2.9)
    hospital_unit("PLATELETS", "HOSP-THY", days_to_expiry=4.0)

    # ---- PLASMA: 12 available (bank 8, Mzuzu 2, QECH 1, Zomba 1)
    for i in range(8):
        add_unit("PLASMA", days_to_expiry=240 + i * 12)
    for _ in range(2):
        hospital_unit("PLASMA", "HOSP-MZR", days_to_expiry=300)
    hospital_unit("PLASMA", "HOSP-QECH", days_to_expiry=280)
    hospital_unit("PLASMA", "HOSP-ZOM", days_to_expiry=260)

    # ---- WHOLE_BLOOD: 6 available (bank 3, Ndirande 1, Chiradzulu 1, Thyolo 1)
    for i in range(3):
        add_unit("WHOLE_BLOOD", days_to_expiry=14 + i * 4)
    hospital_unit("WHOLE_BLOOD", "HOSP-NDI", days_to_expiry=18)
    hospital_unit("WHOLE_BLOOD", "HOSP-CHIR", days_to_expiry=15)
    hospital_unit("WHOLE_BLOOD", "HOSP-THY", days_to_expiry=11)

    # ---- non-available units (not counted as available stock)
    add_unit("PLASMA", status="EXPIRED", days_to_expiry=-2,
             note="Past expiry date. Awaiting discard by the blood bank (demo).")
    add_unit("PRBC", status="QUARANTINE", days_to_expiry=21,
             note="Quarantined: bag seam visual defect reported at receipt (demo).")
    add_unit("WHOLE_BLOOD", status="DISCARDED", days_to_expiry=9,
             note="Discarded: returned after a cold-chain excursion in the demo scenario.")

    # ---- payload of the in-flight mission PB-105
    inflight_prbc = [
        add_unit("PRBC", status="IN_TRANSIT", loc_type="AIRCRAFT", loc_id="PB001", loc_name="Drone #PB001 (in flight)", days_to_expiry=22),
        add_unit("PRBC", status="IN_TRANSIT", loc_type="AIRCRAFT", loc_id="PB001", loc_name="Drone #PB001 (in flight)", days_to_expiry=25),
    ]
    inflight_plt = [
        add_unit("PLATELETS", status="IN_TRANSIT", loc_type="AIRCRAFT", loc_id="PB001", loc_name="Drone #PB001 (in flight)", days_to_expiry=3.8),
    ]

    # ------------------------------------------------------------------ aircraft + compartments
    def approval_pending():
        return json.dumps({"aviation": "PENDING", "clinical": "PENDING", "engineering": "PENDING", "institutional": "PENDING"})

    pb001 = m.Aircraft(
        id="PB001", code="PB001", name="Drone #PB001", model="Penrose BloodlinkMw (demo carrier)", manufacturer="Penrose demo airframe",
        status="IN_FLIGHT", battery_pct=78, firmware="sim-1.2.0", adapter="demo", total_flight_minutes=312, cycles=84,
        last_maintenance=ago(days=20), next_maintenance_due=iso(now + timedelta(days=10)), payload_serial="PLD-2C-0001",
        approvals_json=approval_pending(), lat=0, lng=0, altitude_m=82, speed_kmh=46, heading_deg=52,
        last_seen=iso(now), created_at=ago(days=90),
        notes="DEMO aircraft. Enclosed carrier with two independent compartments (RBC and Platelets).",
    )
    pb002 = m.Aircraft(
        id="PB002", code="PB002", name="Drone #PB002", model="Penrose BloodlinkMw (demo carrier)", manufacturer="Penrose demo airframe",
        status="CHARGING", battery_pct=20, firmware="sim-1.2.0", adapter="demo", total_flight_minutes=246, cycles=61,
        last_maintenance=ago(days=34), next_maintenance_due=iso(now - timedelta(days=4)), payload_serial="PLD-2C-0002",
        approvals_json=approval_pending(), lat=-15.786, lng=35.006, altitude_m=0, speed_kmh=0, heading_deg=0,
        last_seen=iso(now), created_at=ago(days=90),
        notes="DEMO aircraft. Charging at base after a low-battery return.",
    )
    db.add_all([pb001, pb002])

    comp_defs = [
        ("PB001-C1", "PB001", "C1", "RBC Compartment", "PRBC", "TMP-PB001-01", 2.0, 10.0, 4.0, 4.1, 0,
         "Reference range 2–10 °C. Transfusion medicine approval pending."),
        ("PB001-C2", "PB001", "C2", "Platelet Compartment", "PLATELETS", "TMP-PB001-02", 20.0, 24.0, 22.0, 22.8, 1,
         "Reference range 20–24 °C from the dashboard reference. Agitation and transport profile need transfusion medicine approval."),
        ("PB002-C1", "PB002", "C1", "RBC Compartment", "PRBC", "TMP-PB002-01", 2.0, 10.0, 4.0, 5.1, 0,
         "Reference range 2–10 °C. Transfusion medicine approval pending."),
        ("PB002-C2", "PB002", "C2", "Platelet Compartment", "PLATELETS", "TMP-PB002-02", 20.0, 24.0, 22.0, 21.6, 1,
         "Reference range 20–24 °C from the dashboard reference. Agitation and transport profile need transfusion medicine approval."),
    ]
    for cid, aid, code, label, product, sensor, mn, mx, target, cur, agit, note in comp_defs:
        db.add(m.Compartment(
            id=cid, aircraft_id=aid, code=code, label=label, product=product, sensor_id=sensor,
            sensor_model="Demo dual-thermistor probe (not a real device)", min_c=mn, max_c=mx, target_c=target,
            current_temp_c=cur, sensor_connected=1, last_reading_at=iso(now), agitation=agit, note=note,
        ))
        series = {
            "PB001-C1": [4.6, 4.4, 4.5, 4.3, 4.2, 4.3, 4.1],
            "PB001-C2": [22.1, 22.3, 22.6, 22.4, 22.2, 22.5, 22.8],
            "PB002-C1": [5.3, 5.2, 5.0, 4.9, 5.0, 5.1, 5.1],
            "PB002-C2": [21.2, 21.4, 21.5, 21.7, 21.6, 21.5, 21.6],
        }[cid]
        for i, temp in enumerate(series):
            at = iso(now - timedelta(minutes=15 * (len(series) - 1 - i)))
            db.add(m.CompartmentReading(id=new_id("rdg"), compartment_id=cid, at=at, temp_c=temp, sensor_connected=1, source="demo"))

    # ------------------------------------------------------------------ missions + requests + historical units
    def hist_unit(product, hid, status="DELIVERED", note=""):
        h = hospitals[hid]
        return add_unit(product, status=status, loc_type="HOSPITAL", loc_id=hid, loc_name=h.name, days_to_expiry=10, note=note)

    def add_event(unit, at, etype, actor, location, note):
        db.add(m.UnitEvent(id=new_id("uev"), unit_id=unit.id, at=at, event_type=etype, actor=actor, location=location, note=note))

    def add_mev(mission_id, at, etype, note, actor):
        db.add(m.MissionEvent(id=new_id("mev"), mission_id=mission_id, at=at, event_type=etype, note=note, actor=actor))

    def add_mission(ref, *, request_id, aircraft_id, origin, destination, status, priority, created, approved="", dispatched="",
                    launched="", completed="", progress=0.0, distance_km=8.6, eta_min=12, notes=""):
        ms = m.Mission(
            id=new_id("msn"), ref=ref, request_id=request_id, aircraft_id=aircraft_id, origin_id=origin, destination_id=destination,
            status=status, priority=priority, distance_km=distance_km, eta_min=eta_min, progress=progress,
            created_at=created, approved_by=approved, dispatched_at=dispatched, launched_at=launched,
            completed_at=completed, is_demo=1, notes=notes,
        )
        db.add(ms)
        return ms

    def req(ref, hospital_id, product, units_requested, urgency, needed_hours, status, created, requested_by, notes="",
            reviewed_by="", reviewed_hours_after=None, review_note=""):
        r = m.DeliveryRequest(
            id=new_id("req"), ref=ref, hospital_id=hospital_id, product=product, units_requested=units_requested,
            urgency=urgency, needed_by=iso(now + timedelta(hours=needed_hours)), status=status, notes=notes,
            requested_by=requested_by, created_at=created, reviewed_by=reviewed_by,
            reviewed_at=iso(now - timedelta(hours=reviewed_hours_after)) if (reviewed_by and reviewed_hours_after is not None) else "",
            review_note=review_note,
        )
        db.add(r)
        return r

    yday = (now - timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    today0 = now.replace(hour=0, minute=0, second=0, microsecond=0)

    def yday_at(h, mi):
        return iso(yday + timedelta(hours=h, minutes=mi))

    # Requests
    r2044 = req("DR-2044", "HOSP-NDI", "PRBC", 2, "ROUTINE", 10, "REJECTED", ago(days=2, hours=1), "Grace Phiri",
                "Routine top-up for maternity ward.", "Dr. Thoko Banda", 46, "Stock not confirmed for routine delivery; resubmit after the next donation session.")
    r2045 = req("DR-2045", "HOSP-ZOM", "PLATELETS", 1, "URGENT", 6, "DELIVERED", yday_at(7, 50), "Grace Phiri",
                "Platelets for a surgical case.", "Dr. Thoko Banda", 24, "Approved. Unit issued under transfusion officer authority.")
    r2046 = req("DR-2046", "HOSP-NDI", "WHOLE_BLOOD", 2, "URGENT", 8, "DELIVERED", yday_at(8, 30), "Grace Phiri",
                "Post-partum haemorrhage protocol stock.", "Dr. Thoko Banda", 28.8, "Approved.")
    r2047 = req("DR-2047", "HOSP-MZR", "PRBC", 3, "ROUTINE", 12, "DELIVERED", yday_at(21, 40), "Grace Phiri",
                "Paediatric ward top-up at Mzuzu.", "Dr. Thoko Banda", 16.1, "Approved.")
    r2048 = req("DR-2048", "HOSP-CHIR", "PRBC", 3, "ROUTINE", 12, "DELIVERED", ago(hours=5, minutes=25), "Grace Phiri",
                "Maternity ward top-up at Chiradzulu.", "Dr. Thoko Banda", 5.1, "Approved.")
    r2049 = req("DR-2049", "HOSP-QECH", "PLASMA", 4, "ROUTINE", 8, "DELIVERED", ago(hours=1, minutes=10), "Dr. Ruth Kachala",
                "Theatre list plasma request.", "Dr. Thoko Banda", 0.9, "Approved.")
    r2050 = req("DR-2050", "HOSP-QECH", "PLATELETS", 1, "URGENT", 4, "ASSIGNED", ago(minutes=55), "Dr. Ruth Kachala",
                "Urgent theatre list. Blood bank officer added 2 units PRBC to the same payload after review.",
                "Dr. Thoko Banda", 0.8, "Approved. Combined payload: 1 platelet unit requested, 2 PRBC added by transfusion officer.")
    r2051 = req("DR-2051", "HOSP-QECH", "PRBC", 4, "ROUTINE", 18, "REQUESTED", ago(minutes=18), "Dr. Ruth Kachala",
                "Routine top-up for the medical ward. Compatibility and issuing will be confirmed by the hospital blood bank.")

    # Missions
    t100_done = min(now - timedelta(minutes=1), today0 + timedelta(minutes=3))
    ms100 = add_mission("PB-100", request_id=r2045.id, aircraft_id="PB002", origin="BANK-BT", destination="HOSP-ZOM", status="COMPLETED",
                        priority="URGENT", created=iso(t100_done - timedelta(minutes=20)), approved="Dr. Majaliwa",
                        dispatched=iso(t100_done - timedelta(minutes=8)), launched=iso(t100_done - timedelta(minutes=17)),
                        completed=iso(t100_done), progress=1.0, distance_km=41.0, eta_min=15)
    ms101 = add_mission("PB-101", request_id=r2046.id, aircraft_id="PB001", origin="ORG-MUST", destination="HOSP-NDI", status="COMPLETED",
                        priority="URGENT", created=yday_at(8, 30), approved="Dr. Majaliwa", dispatched=yday_at(8, 40),
                        launched=yday_at(8, 50), completed=yday_at(9, 15), progress=1.0, distance_km=9.4, eta_min=18)
    ms102 = add_mission("PB-102", request_id=r2047.id, aircraft_id="PB002", origin="BANK-BT", destination="HOSP-MZR", status="COMPLETED",
                        priority="ROUTINE", created=yday_at(21, 40), approved="Dr. Majaliwa", dispatched=yday_at(21, 50),
                        launched=yday_at(22, 5), completed=yday_at(22, 40), progress=1.0, distance_km=48.5, eta_min=35)
    ms103 = add_mission("PB-103", request_id=r2048.id, aircraft_id="PB001", origin="ORG-MUST", destination="HOSP-CHIR", status="COMPLETED",
                        priority="ROUTINE", created=ago(hours=5, minutes=25), approved="Dr. Majaliwa", dispatched=ago(hours=5, minutes=10),
                        launched=ago(hours=4, minutes=30), completed=ago(minutes=112), progress=1.0, distance_km=14.2, eta_min=18)
    ms104 = add_mission("PB-104", request_id=r2049.id, aircraft_id="PB002", origin="BANK-BT", destination="HOSP-QECH", status="COMPLETED",
                        priority="ROUTINE", created=ago(hours=1, minutes=22), approved="Dr. Majaliwa", dispatched=ago(hours=1, minutes=10),
                        launched=ago(minutes=38), completed=ago(minutes=12), progress=1.0, distance_km=8.6, eta_min=12)

    # In-flight mission PB-105: compute live position along the demo route
    geo = route_geometry(db, "BANK-BT", "HOSP-QECH", 0.42)
    if geo:
        pb001.lat, pb001.lng = geo["drone"]["lat"], geo["drone"]["lng"]
    ms105 = add_mission("PB-105", request_id=r2050.id, aircraft_id="PB001", origin="BANK-BT", destination="HOSP-QECH", status="IN_FLIGHT",
                        priority="URGENT", created=ago(minutes=35), approved="Dr. Majaliwa", dispatched=ago(minutes=28),
                        launched=ago(minutes=25), progress=0.42, distance_km=8.6, eta_min=12,
                        notes="DEMO flight telemetry. Real flights are disabled.")
    db.flush()

    # Mission events
    mev_plan = [
        (ms100, [(t100_done - timedelta(minutes=20), "CREATED", "Request DR-2045 linked."), (t100_done - timedelta(minutes=8), "DISPATCHED", "Aircraft PB002 assigned."), (t100_done - timedelta(minutes=17), "DEMO_LAUNCHED", "Demo flight simulation started."), (t100_done, "COMPLETED", "Delivered and confirmed in the demo record.")]),
        (ms101, [(yday + timedelta(hours=8, minutes=30), "CREATED", "Request DR-2046 linked."), (yday + timedelta(hours=8, minutes=40), "DISPATCHED", "Aircraft PB001 assigned."), (yday + timedelta(hours=8, minutes=50), "DEMO_LAUNCHED", "Demo flight simulation started."), (yday + timedelta(hours=9, minutes=15), "COMPLETED", "Delivered and confirmed in the demo record.")]),
        (ms102, [(yday + timedelta(hours=21, minutes=40), "CREATED", "Request DR-2047 linked."), (yday + timedelta(hours=21, minutes=50), "DISPATCHED", "Aircraft PB002 assigned."), (yday + timedelta(hours=22, minutes=5), "DEMO_LAUNCHED", "Demo flight simulation started."), (yday + timedelta(hours=22, minutes=40), "COMPLETED", "Delivered and confirmed in the demo record.")]),
        (ms103, [(now - timedelta(hours=5, minutes=25), "CREATED", "Request DR-2048 linked."), (now - timedelta(hours=5, minutes=10), "DISPATCHED", "Aircraft PB001 assigned."), (now - timedelta(hours=4, minutes=30), "DEMO_LAUNCHED", "Demo flight simulation started."), (now - timedelta(minutes=112), "COMPLETED", "Delivered and confirmed in the demo record.")]),
        (ms104, [(now - timedelta(hours=1, minutes=22), "CREATED", "Request DR-2049 linked."), (now - timedelta(hours=1, minutes=10), "DISPATCHED", "Aircraft PB002 assigned."), (now - timedelta(minutes=38), "DEMO_LAUNCHED", "Demo flight simulation started."), (now - timedelta(minutes=12), "COMPLETED", "Delivered and confirmed in the demo record.")]),
        (ms105, [(now - timedelta(minutes=35), "CREATED", "Request DR-2050 linked."), (now - timedelta(minutes=30), "APPROVED", "Approved by Dr. Majaliwa."), (now - timedelta(minutes=29), "MANIFEST_SET", "Manifest: 2 units PRBC (C1) and 1 unit Platelets (C2). 2 PRBC added by transfusion officer."), (now - timedelta(minutes=28), "DISPATCHED", "Aircraft PB001 assigned."), (now - timedelta(minutes=25), "DEMO_LAUNCHED", "Demo flight simulation started. Real flight commands are disabled.")]),
    ]
    for ms, evs in mev_plan:
        for at, etype, note in evs:
            add_mev(ms.id, iso(at), etype, note, "Grace Phiri" if etype in ("CREATED", "DISPATCHED") else "System")

    # ------------------------------------------------------------------ historical delivered units + manifest for PB-105
    def deliver_units(mission, qty, product, hid, at_launch, at_done):
        h = hospitals[hid]
        out = []
        for _ in range(qty):
            u = hist_unit(product, hid)
            out.append(u)
            db.add(m.MissionUnit(mission_id=mission.id, unit_id=u.id, compartment_code="C1" if product == "PRBC" else "C2"))
            origin_name = "Blood Bank (Blantyre)" if mission.origin_id == "BANK-BT" else "MUST Teaching Hospital Blood Bank"
            add_event(u, at_launch, "ISSUED", "Dr. Thoko Banda", origin_name, f"Issued for mission {mission.ref}.")
            add_event(u, at_launch, "LOADED_ON_AIRCRAFT", "Kondwani Mbewe", f"Drone #{mission.aircraft_id}", f"Loaded into compartment {'C1' if product == 'PRBC' else 'C2'}.")
            add_event(u, at_done, "DELIVERED", "System", h.name, "Delivery confirmed in the demo record.")
            add_event(u, at_done, "STORED_AT_HOSPITAL", "System", h.name, "Stored in the hospital blood bank (demo).")
        return out

    deliver_units(ms100, 1, "PLATELETS", "HOSP-ZOM", iso(t100_done - timedelta(minutes=17)), iso(t100_done))
    deliver_units(ms101, 2, "WHOLE_BLOOD", "HOSP-NDI", yday_at(8, 50), yday_at(9, 15))
    deliver_units(ms102, 3, "PRBC", "HOSP-MZR", yday_at(22, 5), yday_at(22, 40))
    deliver_units(ms103, 3, "PRBC", "HOSP-CHIR", ago(hours=4, minutes=30), ago(minutes=112))
    deliver_units(ms104, 4, "PLASMA", "HOSP-QECH", ago(minutes=38), ago(minutes=12))

    for u in inflight_prbc + inflight_plt:
        comp = "C1" if u.product == "PRBC" else "C2"
        db.add(m.MissionUnit(mission_id=ms105.id, unit_id=u.id, compartment_code=comp))
        add_event(u, ago(minutes=29), "RESERVED", "Dr. Thoko Banda", "Blood Bank (Blantyre)", f"Reserved for mission PB-105 ({u.product}).")
        add_event(u, ago(minutes=27), "ISSUED", "Dr. Thoko Banda", "Blood Bank (Blantyre)", "Released to mission PB-105 under transfusion officer authority.")
        add_event(u, ago(minutes=26), "LOADED_ON_AIRCRAFT", "Kondwani Mbewe", "Drone #PB001", f"Loaded into compartment {comp} of the two-compartment carrier.")
        u.location_type = "AIRCRAFT"
        u.location_id = "PB001"
        u.location_name = "Drone #PB001 (in flight)"

    # ------------------------------------------------------------------ alerts (4, two unread)
    alerts = [
        ("warning", "aircraft", "Battery at 20% – Drone PB002",
         "Battery is at 20%, below the 30% dispatch reserve. Drone PB002 is charging at base. (DEMO data)", "PB002", 0, now - timedelta(minutes=10)),
        ("info", "mission", "Mission PB104 completed successfully",
         "Delivery to Queen Elizabeth Central Hospital confirmed in the demo record.", ms104.ref, 1, now - timedelta(minutes=12)),
        ("success", "coldchain", "Temperature normal – PB001",
         "RBC compartment 4.1 °C (2–10 °C) and platelet compartment 22.8 °C (20–24 °C) are within their demo ranges.", "PB001-C1", 1, now - timedelta(minutes=14)),
        ("info", "request", "New delivery request from Queen Elizabeth Central Hospital",
         f"{r2051.ref}: 4 units PRBC, routine urgency. Awaiting review.", r2051.ref, 0, now - timedelta(minutes=18)),
    ]
    for severity, category, title, message, ref, read, at in alerts:
        db.add(m.Alert(id=new_id("alr"), at=iso(at), severity=severity, category=category, title=title, message=message,
                       source_ref=ref, read=read, acknowledged_by="Dr. Majaliwa" if read else "",
                       acknowledged_at=iso(at + timedelta(minutes=1)) if read else ""))

    # ------------------------------------------------------------------ settings + audit
    settings = [
        ("real_flight_ops_enabled", "false" if not FLIGHT_OPS_ENABLED else "true", "Real flight commands. Code constant: cannot be enabled through the API."),
        ("real_blood_transport_enabled", "false" if not REAL_BLOOD_TRANSPORT_ENABLED else "true", "Real blood transport. Stays disabled until approvals exist."),
        ("demo_mode", "true" if DEMO_MODE else "false", "All records are DEMO data."),
        ("ai_advisory_only", "true", "AI outputs are advisory and never authorise release, compatibility or flight."),
        ("db_target", DB_TARGET, "Database in use. PostgreSQL is the production target via DATABASE_URL."),
        ("app_version", APP_VERSION, "Application version."),
        ("demo_anchor_at", iso(now), "DEMO only: time stamp of the last demo clock anchor. Event times are moved forward on server start so relative labels (x min ago, today, expiry) stay correct."),
    ]
    for key, value, desc in settings:
        db.add(m.Setting(key=key, value=value, description=desc))

    audit(db, users["admin"], "DEMO_DATA_SEEDED", "system", "", "Demo dataset loaded: 7 users, 6 hospitals, 2 demo aircraft, blood units, requests, missions and cold-chain readings.")
    audit(db, users["lab.officer"], "REQUEST_REVIEWED", "delivery_request", r2050.ref, "APPROVED. Combined payload approved by transfusion officer.")
    audit(db, users["dr.majaliwa"], "MISSION_APPROVED", "mission", ms105.ref, "Mission PB-105 approved (demo).")
    audit(db, users["aviation"], "DEMO_MISSION_LAUNCHED", "mission", ms105.ref, "Demo flight simulation started. Real flight commands are disabled.")

    db.commit()
    return {"users": len(user_rows), "hospitals": len(hosp_rows), "units": len(units), "aircraft": 2, "missions": 6, "requests": 8, "alerts": len(alerts)}


def ensure_seed(db: Session) -> bool:
    """Seed only when the database has no users. Returns True if seeding ran."""
    if db.query(m.User).count() > 0:
        return False
    seed_demo(db)
    return True


def reanchor_demo(db: Session) -> bool:
    """DEMO only: move stored event times forward by the time since the last anchor.

    The dataset is seeded with times relative to the seed moment (mission completed 12 min ago,
    alert 10 min ago, completed today, units expiring in 2 days). When the demo server is opened
    again later, this keeps those relative labels valid. It is skipped when DEMO_MODE is off.
    """
    from sqlalchemy import select, update

    from .utils import parse_iso

    if not DEMO_MODE:
        return False
    anchor_row = db.get(m.Setting, "demo_anchor_at")
    now = utcnow()
    if anchor_row is None or not anchor_row.value:
        return False
    anchor = parse_iso(anchor_row.value)
    if anchor is None:
        return False
    delta = now - anchor
    if delta.total_seconds() < 60:
        return False
    for table in m.Base.metadata.sorted_tables:
        pk = list(table.primary_key.columns)
        if len(pk) != 1:
            continue
        ts_cols = [c for c in table.columns if c.name == "at" or c.name.endswith("_at")]
        if not ts_cols:
            continue
        for row in db.execute(select(pk[0], *ts_cols)).all():
            values = {}
            for col in ts_cols:
                dt = parse_iso(row._mapping[col])
                if dt is not None:
                    values[col.name] = iso(dt + delta)
            if values:
                db.execute(update(table).where(pk[0] == row[0]).values(**values))
    anchor_row.value = iso(now)
    db.commit()
    return True
