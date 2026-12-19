"""API, database, permissions, workflow and safety tests for Penrose BloodlinkMw (DEMO data)."""
from conftest import auth


# ------------------------------------------------------------------ auth and health
def test_health_reports_demo_and_disabled_flight_ops(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["demo_mode"] is True
    assert body["flight_ops_enabled"] is False
    assert body["real_blood_transport_enabled"] is False
    assert body["ai_advisory_only"] is True


def test_login_success_failure_and_me(client):
    assert client.post("/api/auth/login", json={"username": "dr.majaliwa", "password": "wrong"}).status_code == 401
    r = client.post("/api/auth/login", json={"username": "dr.majaliwa", "password": "demo1234"})
    assert r.status_code == 200
    body = r.json()
    assert body["user"]["role"] == "control_director"
    assert body["user"]["display_name"] == "Dr. Majaliwa"
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {body['token']}"})
    assert me.status_code == 200
    assert me.json()["username"] == "dr.majaliwa"


def test_protected_routes_require_token(client):
    assert client.get("/api/dashboard").status_code == 401
    assert client.get("/api/inventory").status_code == 401
    assert client.get("/api/dashboard", headers={"Authorization": "Bearer not-a-token"}).status_code == 401


def test_demo_accounts_listed(client):
    r = client.get("/api/auth/demo-accounts")
    assert r.status_code == 200
    names = [a["username"] for a in r.json()]
    assert "dr.majaliwa" in names and "lab.officer" in names and "aviation" in names
    assert len(names) == 7


# ------------------------------------------------------------------ dashboard
def test_dashboard_matches_reference_values(client):
    h = auth(client, "dr.majaliwa")
    r = client.get("/api/dashboard", headers=h)
    assert r.status_code == 200
    d = r.json()
    k = d["kpis"]
    assert k["inventory"]["value"] == 24 and k["inventory"]["delta"] == 2
    assert k["active_missions"]["value"] == 1 and k["active_missions"]["of"] == 2
    assert k["completed_today"]["value"] == 3 and k["completed_today"]["delta"] == 1
    assert k["partner_hospitals"]["value"] == 6 and k["partner_hospitals"]["connected"] == 6
    table = {row["product"]: row for row in d["inventory_table"]}
    assert [table[p]["available"] for p in ("PRBC", "PLATELETS", "PLASMA", "WHOLE_BLOOD")] == [14, 8, 12, 6]
    assert all(row["status"] == "Good" for row in d["inventory_table"])
    assert [m["ref"] for m in d["recent_missions"]] == ["PB-104", "PB-103", "PB-102", "PB-101"]
    labels = {m["ref"]: m["time_label"] for m in d["recent_missions"]}
    assert labels["PB-102"] == "Yesterday" and labels["PB-101"] == "Yesterday"
    am = d["active_mission"]
    assert am["ref"] == "PB-105" and am["aircraft_code"] == "PB001" and am["eta_min"] == 12 and am["distance_km"] == 8.6
    assert am["route"]["origin"]["name"] == "Blood Bank (Blantyre)"
    assert am["route"]["destination"]["name"] == "Queen Elizabeth Central Hospital"
    cc = d["cold_chain"]
    assert cc["overall"] == "All Normal"
    temps = {c["product"]: c["current_temp_c"] for c in cc["compartments"]}
    assert temps == {"PRBC": 4.1, "PLATELETS": 22.8}
    assert len(d["alerts"]) == 4
    assert sum(1 for a in d["alerts"] if not a["read"]) == 2
    assert d["flags"]["flight_ops_enabled"] is False


# ------------------------------------------------------------------ inventory
def test_inventory_summary_and_filters(client):
    h = auth(client, "dr.majaliwa")
    r = client.get("/api/inventory", headers=h)
    assert r.status_code == 200
    s = r.json()["summary"]
    assert s["available_network"] == 40
    assert s["available_bank"] == 24
    assert s["in_transit"] == 3
    assert s["by_product"] == {"PRBC": 14, "PLATELETS": 8, "PLASMA": 12, "WHOLE_BLOOD": 6}
    r2 = client.get("/api/inventory?product=PRBC&status=AVAILABLE", headers=h)
    units = r2.json()["units"]
    assert len(units) == 14 and all(u["product"] == "PRBC" for u in units)
    r3 = client.get("/api/inventory?search=QUARANTINE", headers=h)
    assert r3.status_code == 200


def test_register_unit_permissions_and_trace(client):
    lab = auth(client, "lab.officer")
    disp = auth(client, "dispatch")
    body = {"product": "PRBC", "blood_group": "O+", "note": "Test unit"}
    assert client.post("/api/inventory", json=body, headers=disp).status_code == 403
    r = client.post("/api/inventory", json=body, headers=lab)
    assert r.status_code == 201
    unit = r.json()
    assert unit["unit_code"].startswith("PRBC-") and unit["status"] == "AVAILABLE"
    assert client.post("/api/inventory", json={"product": "PRBC", "blood_group": "XX"}, headers=lab).status_code == 422
    detail = client.get(f"/api/inventory/{unit['unit_code']}", headers=lab).json()
    assert detail["events"][0]["event_type"] == "REGISTERED"
    # quarantine then release
    q = client.post(f"/api/inventory/{unit['unit_code']}/status", json={"status": "QUARANTINE", "reason": "Visual check"}, headers=lab)
    assert q.status_code == 200 and q.json()["status"] == "QUARANTINE"
    assert client.post(f"/api/inventory/{unit['unit_code']}/status", json={"status": "DISCARDED", "reason": "x"}, headers=disp).status_code == 403
    rel = client.post(f"/api/inventory/{unit['unit_code']}/status", json={"status": "AVAILABLE", "reason": "Checked"}, headers=lab)
    assert rel.status_code == 200 and rel.json()["status"] == "AVAILABLE"
    # invalid transition
    bad = client.post(f"/api/inventory/{unit['unit_code']}/status", json={"status": "TRANSFUSED"}, headers=lab)
    assert bad.status_code == 409
    detail = client.get(f"/api/inventory/{unit['unit_code']}", headers=lab).json()
    assert [e["event_type"] for e in detail["events"]] == ["REGISTERED", "STATUS_QUARANTINE", "STATUS_AVAILABLE"]


def test_expired_unit_cannot_be_released(client):
    lab = auth(client, "lab.officer")
    units = client.get("/api/inventory?status=EXPIRED", headers=lab).json()["units"]
    assert len(units) == 1
    code = units[0]["unit_code"]
    assert client.post(f"/api/inventory/{code}/status", json={"status": "AVAILABLE"}, headers=lab).status_code == 409
    assert client.post(f"/api/inventory/{code}/status", json={"status": "DISCARDED", "reason": "Past expiry"}, headers=lab).status_code == 200


# ------------------------------------------------------------------ delivery requests
def test_request_creation_scoping_and_review(client):
    clinician = auth(client, "qech.clinician")
    lab = auth(client, "lab.officer")
    disp = auth(client, "dispatch")
    # clinician creates for own hospital (other hospital is refused)
    r = client.post("/api/delivery-requests", json={"hospital_id": "HOSP-ZOM", "product": "PRBC", "units_requested": 2}, headers=clinician)
    assert r.status_code == 403
    r = client.post("/api/delivery-requests", json={"product": "PRBC", "units_requested": 2, "urgency": "URGENT"}, headers=clinician)
    assert r.status_code == 201
    req = r.json()
    assert req["hospital_id"] == "HOSP-QECH" and req["status"] == "REQUESTED" and req["ref"].startswith("DR-")
    # clinician sees only own hospital requests
    mine = client.get("/api/delivery-requests", headers=clinician).json()["requests"]
    assert all(x["hospital_id"] == "HOSP-QECH" for x in mine)
    # clinician cannot review
    assert client.post(f"/api/delivery-requests/{req['ref']}/review", json={"decision": "APPROVED"}, headers=clinician).status_code == 403
    # reject needs a reason
    assert client.post(f"/api/delivery-requests/{req['ref']}/review", json={"decision": "REJECTED", "note": ""}, headers=lab).status_code == 422
    ok = client.post(f"/api/delivery-requests/{req['ref']}/review", json={"decision": "APPROVED", "note": "Stock available"}, headers=lab)
    assert ok.status_code == 200 and ok.json()["status"] == "APPROVED"
    # second review is refused
    assert client.post(f"/api/delivery-requests/{req['ref']}/review", json={"decision": "APPROVED"}, headers=disp).status_code == 409
    # cancel approved request
    c = client.post(f"/api/delivery-requests/{req['ref']}/cancel", headers=disp)
    assert c.status_code == 200 and c.json()["status"] == "CANCELLED"


# ------------------------------------------------------------------ missions workflow
def test_mission_workflow_and_real_launch_blocked(client):
    director = auth(client, "dr.majaliwa")
    disp = auth(client, "dispatch")
    lab = auth(client, "lab.officer")
    avia = auth(client, "aviation")

    # create a new request and approve it
    req = client.post("/api/delivery-requests", json={"hospital_id": "HOSP-QECH", "product": "PRBC", "units_requested": 1, "urgency": "URGENT"}, headers=disp).json()
    assert client.post(f"/api/delivery-requests/{req['ref']}/review", json={"decision": "APPROVED", "note": "ok"}, headers=lab).status_code == 200

    # PB001 is in flight -> refused; PB002 battery 20% -> refused
    assert client.post("/api/missions", json={"request_ref": req["ref"], "aircraft_id": "PB001"}, headers=disp).status_code == 409
    r = client.post("/api/missions", json={"request_ref": req["ref"], "aircraft_id": "PB002"}, headers=disp)
    assert r.status_code == 409 and "30%" in r.json()["detail"]

    # charge PB002 with the demo simulator, then create the mission
    assert client.post("/api/demo/simulate/battery", json={"aircraft_id": "PB002", "battery_pct": 85}, headers=disp).status_code == 403
    assert client.post("/api/demo/simulate/battery", json={"aircraft_id": "PB002", "battery_pct": 85}, headers=avia).status_code == 200
    r = client.post("/api/missions", json={"request_ref": req["ref"], "aircraft_id": "PB002"}, headers=disp)
    assert r.status_code == 201
    ms = r.json()
    ref = ms["ref"]
    assert ms["status"] == "PLANNED" and ms["aircraft_code"] == "PB002"
    assert client.get("/api/delivery-requests", headers=disp).json()["requests"][0]["status"] == "ASSIGNED"

    # permissions
    assert client.post(f"/api/missions/{ref}/approve", headers=disp).status_code == 403
    assert client.post(f"/api/missions/{ref}/approve", headers=director).status_code == 200

    # manifest: wrong compartment refused, right compartment accepted
    prbc = [u for u in client.get("/api/inventory?product=PRBC&status=AVAILABLE", headers=lab).json()["units"] if u["location_type"] == "BANK"][0]
    wrong = client.post(f"/api/missions/{ref}/manifest", json={"units": [{"unit_ref": prbc["unit_code"], "compartment_code": "C2"}]}, headers=lab)
    assert wrong.status_code == 409
    assert client.post(f"/api/missions/{ref}/manifest", json={"units": [{"unit_ref": prbc["unit_code"], "compartment_code": "C1"}]}, headers=disp).status_code == 403
    man = client.post(f"/api/missions/{ref}/manifest", json={"units": [{"unit_ref": prbc["unit_code"], "compartment_code": "C1"}]}, headers=lab)
    assert man.status_code == 200 and man.json()["payload_count"] == 1
    assert man.json()["payload"][0]["status"] == "RESERVED"

    # dispatch requires aviation operator
    assert client.post(f"/api/missions/{ref}/dispatch", headers=disp).status_code == 403
    assert client.post(f"/api/missions/{ref}/dispatch", headers=avia).status_code == 200

    # REAL launch is always blocked
    blocked = client.post(f"/api/missions/{ref}/launch", headers=avia)
    assert blocked.status_code == 423
    assert blocked.json()["detail"]["code"] == "REAL_FLIGHT_OPS_DISABLED"

    # DEMO simulation: launch -> progress -> delivered
    sim = client.post(f"/api/missions/{ref}/simulate", json={"step": "launch"}, headers=avia)
    assert sim.status_code == 200 and sim.json()["status"] == "IN_FLIGHT"
    unit_after = client.get(f"/api/inventory/{prbc['unit_code']}", headers=lab).json()["unit"]
    assert unit_after["status"] == "IN_TRANSIT" and unit_after["location_type"] == "AIRCRAFT"
    prog = client.post(f"/api/missions/{ref}/simulate", json={"step": "in_flight"}, headers=avia)
    assert prog.status_code == 200 and prog.json()["progress"] > sim.json()["progress"]
    done = client.post(f"/api/missions/{ref}/simulate", json={"step": "delivered"}, headers=avia)
    assert done.status_code == 200 and done.json()["status"] == "COMPLETED"
    unit_final = client.get(f"/api/inventory/{prbc['unit_code']}", headers=lab).json()["unit"]
    assert unit_final["status"] == "DELIVERED" and unit_final["location_id"] == "HOSP-QECH"
    reqs = {x["ref"]: x for x in client.get("/api/delivery-requests", headers=disp).json()["requests"]}
    assert reqs[req["ref"]]["status"] == "DELIVERED"
    # advisory is recorded but never sent
    adv = client.post(f"/api/missions/{ref}/advisory", json={"message": "Hold position for weather check"}, headers=disp)
    assert adv.status_code == 200 and adv.json()["sent_to_aircraft"] is False


def test_mission_cancel_releases_reserved_units(client):
    director = auth(client, "dr.majaliwa")
    disp = auth(client, "dispatch")
    lab = auth(client, "lab.officer")
    avia = auth(client, "aviation")
    client.post("/api/demo/simulate/battery", json={"aircraft_id": "PB002", "battery_pct": 90}, headers=avia)
    req = client.post("/api/delivery-requests", json={"hospital_id": "HOSP-ZOM", "product": "PLASMA", "units_requested": 1}, headers=disp).json()
    client.post(f"/api/delivery-requests/{req['ref']}/review", json={"decision": "APPROVED"}, headers=lab)
    ms = client.post("/api/missions", json={"request_ref": req["ref"], "aircraft_id": "PB002"}, headers=disp).json()
    client.post(f"/api/missions/{ms['ref']}/approve", headers=director)
    plasma = [u for u in client.get("/api/inventory?product=PLASMA&status=AVAILABLE", headers=lab).json()["units"] if u["location_type"] == "BANK"][0]
    client.post(f"/api/missions/{ms['ref']}/manifest", json={"units": [{"unit_ref": plasma["unit_code"], "compartment_code": "C1"}]}, headers=lab)
    # plasma in the RBC compartment is refused (product mismatch)
    assert client.post(f"/api/missions/{ms['ref']}/manifest", json={"units": [{"unit_ref": plasma["unit_code"], "compartment_code": "C2"}]}, headers=lab).status_code == 409
    client.post(f"/api/missions/{ms['ref']}/manifest", json={"units": [{"unit_ref": plasma["unit_code"], "compartment_code": "C1"}]}, headers=lab)
    c = client.post(f"/api/missions/{ms['ref']}/cancel", headers=disp)
    assert c.status_code == 200 and c.json()["status"] == "CANCELLED"
    assert client.get(f"/api/inventory/{plasma['unit_code']}", headers=lab).json()["unit"]["status"] == "AVAILABLE"


# ------------------------------------------------------------------ aircraft and safety gate
def test_aircraft_registration_two_compartments_and_command_gate(client):
    avia = auth(client, "aviation")
    disp = auth(client, "dispatch")
    r = client.get("/api/aircraft", headers=avia)
    assert r.status_code == 200
    body = r.json()
    assert body["real_flight_enabled"] is False
    assert len(body["aircraft"]) == 2
    for a in body["aircraft"]:
        assert len(a["compartments"]) == 2
        assert {c["product"] for c in a["compartments"]} == {"PRBC", "PLATELETS"}
        assert all(v == "PENDING" for v in a["approvals"].values())

    assert client.post("/api/aircraft", json={"code": "PB003"}, headers=disp).status_code == 403
    new = client.post("/api/aircraft", json={"code": "PB003", "name": "Drone #PB003", "model": "Demo X"}, headers=avia)
    assert new.status_code == 201
    a = new.json()
    assert a["code"] == "PB003" and len(a["compartments"]) == 2
    assert a["compartments"][0]["min_c"] == 2.0 and a["compartments"][0]["max_c"] == 10.0
    assert a["compartments"][1]["min_c"] == 20.0 and a["compartments"][1]["max_c"] == 24.0
    assert client.post("/api/aircraft", json={"code": "PB003"}, headers=avia).status_code == 409

    cmd = client.post("/api/aircraft/PB001/command", json={"command": "ARM_MOTORS"}, headers=avia)
    assert cmd.status_code == 423 and cmd.json()["detail"]["code"] == "REAL_FLIGHT_OPS_DISABLED"
    adv = client.post("/api/aircraft/PB001/advisory", json={"message": "Return to base when safe"}, headers=disp)
    assert adv.status_code == 200 and adv.json()["sent_to_aircraft"] is False

    m = client.post("/api/aircraft/PB003/maintenance-log", json={"note": "Pre-flight inspection (demo)"}, headers=avia)
    assert m.status_code == 200 and m.json()["next_maintenance_due"] > m.json()["last_maintenance"]


# ------------------------------------------------------------------ cold chain
def test_cold_chain_sensor_disconnect_and_abnormal_reading(client):
    avia = auth(client, "aviation")
    lab = auth(client, "lab.officer")
    overview = client.get("/api/cold-chain", headers=avia).json()
    assert len(overview["compartments"]) == 4
    assert overview["all_normal"] is True

    # sensor disconnect
    d = client.post("/api/demo/simulate/coldchain", json={"compartment_id": "PB001-C1", "mode": "disconnect"}, headers=avia)
    assert d.status_code == 200
    assert d.json()["status"] == "SENSOR_FAULT" and d.json()["alert_created"] is True
    assert d.json()["compartment"]["sensor_connected"] is False
    alerts = client.get("/api/alerts", headers=avia).json()["alerts"]
    assert any("Sensor disconnected" in a["title"] and a["severity"] == "critical" for a in alerts)

    # reconnect -> normal
    rc = client.post("/api/demo/simulate/coldchain", json={"compartment_id": "PB001-C1", "mode": "reconnect"}, headers=avia)
    assert rc.status_code == 200 and rc.json()["status"] == "NORMAL"

    # abnormal reading on platelets
    ab = client.post("/api/demo/simulate/coldchain", json={"compartment_id": "PB001-C2", "mode": "abnormal"}, headers=avia)
    assert ab.status_code == 200 and ab.json()["status"] == "EXCURSION"
    assert ab.json()["compartment"]["current_temp_c"] > 24.0
    alerts = client.get("/api/alerts", headers=avia).json()["alerts"]
    assert any("Temperature excursion" in a["title"] for a in alerts)
    dash = client.get("/api/dashboard", headers=avia).json()
    assert dash["cold_chain"]["all_normal"] is False

    # restore normal
    nm = client.post("/api/demo/simulate/coldchain", json={"compartment_id": "PB001-C2", "mode": "normal"}, headers=avia)
    assert nm.status_code == 200 and nm.json()["status"] == "NORMAL"

    # ingest endpoint (sensor adapter entry point)
    ing = client.post("/api/cold-chain/ingest", json={"sensor_id": "TMP-PB002-01", "temp_c": 5.5, "connected": True}, headers=avia)
    assert ing.status_code == 200 and ing.json()["status"] == "NORMAL"
    bad = client.post("/api/cold-chain/ingest", json={"sensor_id": "TMP-PB002-01", "temp_c": 14.0, "connected": True}, headers=avia)
    assert bad.status_code == 200 and bad.json()["status"] == "EXCURSION" and bad.json()["alert_created"] is True

    # thresholds: only blood bank officer / admin
    assert client.post("/api/cold-chain/PB001-C1/thresholds", json={"min_c": 2, "max_c": 6}, headers=avia).status_code == 403
    assert client.post("/api/cold-chain/PB001-C1/thresholds", json={"min_c": 6, "max_c": 2}, headers=lab).status_code == 422
    ok = client.post("/api/cold-chain/PB001-C1/thresholds", json={"min_c": 2, "max_c": 6}, headers=lab)
    assert ok.status_code == 200 and ok.json()["max_c"] == 6.0


# ------------------------------------------------------------------ AI advisory module
def test_ai_insights_are_advisory_and_read_only(client):
    director = auth(client, "dr.majaliwa")
    clinician = auth(client, "qech.clinician")
    before = client.get("/api/inventory", headers=director).json()["summary"]
    r = client.get("/api/ai/insights", headers=director)
    assert r.status_code == 200
    body = r.json()
    assert body["advisory_only"] is True and body["data_basis"] == "DEMO data"
    assert "never authorise blood release" in body["disclaimer"].lower()
    cats = {i["category"] for i in body["insights"]}
    for expected in ("Demand forecasting", "Inventory shortage prediction", "Expiry risk detection", "Delivery optimisation",
                     "Cold-chain anomaly detection", "Aircraft maintenance prediction", "Operational analytics"):
        assert expected in cats, expected
    assert all(i["advisory"] is True for i in body["insights"])
    assert any(i["key"].startswith("expiry:") for i in body["insights"])
    assert any(i["key"].startswith("maintenance:PB002") for i in body["insights"])
    after = client.get("/api/inventory", headers=director).json()["summary"]
    assert before == after
    # AI module has no write endpoints for operations
    assert client.post("/api/ai/insights", headers=director).status_code == 405
    assert client.post("/api/ai/release", json={"unit": "x"}, headers=director).status_code in (404, 405)
    # acknowledgement is restricted and changes no operational data
    assert client.post("/api/ai/acknowledge", json={"insight_key": "demand_forecast"}, headers=clinician).status_code == 403
    ack = client.post("/api/ai/acknowledge", json={"insight_key": "demand_forecast", "note": "Reviewed in demo"}, headers=director)
    assert ack.status_code == 200 and ack.json()["acknowledged"] is True
    assert client.get("/api/inventory", headers=director).json()["summary"] == before


# ------------------------------------------------------------------ reports
def test_reports_summary_and_csv_export(client):
    director = auth(client, "dr.majaliwa")
    clinician = auth(client, "qech.clinician")
    assert client.get("/api/reports/summary", headers=clinician).status_code == 403
    s = client.get("/api/reports/summary", headers=director)
    assert s.status_code == 200
    body = s.json()
    assert body["data_label"] == "DEMO DATA"
    assert body["inventory"]["available_by_product"] == {"PRBC": 14, "PLATELETS": 8, "PLASMA": 12, "WHOLE_BLOOD": 6}
    assert len(body["missions"]["last_14_days"]) == 14
    assert body["cold_chain"]["compliance_pct"] == 100.0
    csv = client.get("/api/reports/export?type=inventory", headers=director)
    assert csv.status_code == 200 and csv.headers["content-type"].startswith("text/csv")
    assert csv.text.splitlines()[0].startswith("unit_code,product,blood_group")
    assert len(csv.text.splitlines()) > 40
    assert client.get("/api/reports/export?type=audit", headers=director).status_code == 200
    assert client.get("/api/reports/export?type=nonsense", headers=director).status_code == 422


# ------------------------------------------------------------------ hospitals, alerts, admin
def test_hospital_registration_and_update(client):
    director = auth(client, "dr.majaliwa")
    clinician = auth(client, "qech.clinician")
    assert client.post("/api/hospitals", json={"name": "Test District Hospital"}, headers=clinician).status_code == 403
    r = client.post("/api/hospitals", json={"name": "Test District Hospital", "district": "Blantyre", "has_cold_storage": True}, headers=director)
    assert r.status_code == 201
    h = r.json()
    assert h["code"].startswith("HOSP-") and h["connected"] is True
    p = client.patch(f"/api/hospitals/{h['id']}", json={"connected": False, "phone": "+265 000"}, headers=director)
    assert p.status_code == 200 and p.json()["connected"] is False
    lst = client.get("/api/hospitals", headers=director).json()
    assert lst["total"] == 7


def test_alerts_mark_read(client):
    h = auth(client, "dr.majaliwa")
    before = client.get("/api/alerts/unread-count", headers=h).json()["unread"]
    assert before == 2
    alerts = client.get("/api/alerts", headers=h).json()["alerts"]
    unread = next(a for a in alerts if not a["read"])
    assert client.post(f"/api/alerts/{unread['id']}/read", headers=h).status_code == 200
    assert client.get("/api/alerts/unread-count", headers=h).json()["unread"] == before - 1
    client.post("/api/alerts/read-all", headers=h)
    assert client.get("/api/alerts/unread-count", headers=h).json()["unread"] == 0


def test_admin_users_roles_audit_settings_and_reset(client):
    admin = auth(client, "admin")
    auditor = auth(client, "auditor")
    director = auth(client, "dr.majaliwa")
    assert client.get("/api/admin/users", headers=director).status_code == 403
    users = client.get("/api/admin/users", headers=admin).json()["users"]
    assert len(users) == 7
    roles = client.get("/api/admin/roles", headers=director).json()
    assert len(roles["roles"]) == 7 and len(roles["matrix"]) >= 15
    assert any(row["action"] == "Issue real flight commands" and row["roles"] == [] for row in roles["matrix"])

    new = client.post("/api/admin/users", json={"username": "test.nurse", "display_name": "Test Nurse", "role": "hospital_clinician", "hospital_id": "HOSP-QECH", "password": "password123"}, headers=admin)
    assert new.status_code == 201
    assert client.post("/api/admin/users", json={"username": "test.nurse", "display_name": "Dup", "role": "auditor", "password": "password123"}, headers=admin).status_code == 409
    assert client.post("/api/admin/users", json={"username": "x", "display_name": "Bad", "role": "auditor", "password": "password123"}, headers=admin).status_code == 422
    # cannot deactivate self
    me = next(u for u in users if u["username"] == "admin")
    assert client.patch(f"/api/admin/users/{me['id']}", json={"active": False}, headers=admin).status_code == 409
    # deactivated user cannot log in
    tid = new.json()["id"]
    assert client.patch(f"/api/admin/users/{tid}", json={"active": False}, headers=admin).status_code == 200
    assert client.post("/api/auth/login", json={"username": "test.nurse", "password": "password123"}).status_code == 403

    audit = client.get("/api/admin/audit", headers=auditor)
    assert audit.status_code == 200 and len(audit.json()["entries"]) > 0
    assert client.get("/api/admin/audit", headers=auth(client, "dispatch")).status_code == 403
    settings = client.get("/api/admin/settings", headers=admin).json()
    assert settings["flags"]["flight_ops_enabled"] is False
    assert settings["flags"]["real_blood_transport_enabled"] is False
    oq = client.get("/api/admin/open-questions", headers=director).json()["open_questions"]
    assert len(oq) >= 10 and all(q["status"] == "OPEN" for q in oq)
    reset = client.post("/api/admin/demo-reset", headers=admin)
    assert reset.status_code == 200 and reset.json()["reset"] is True
    # Demo reset recreates the demo users, so sign in again before the permission check.
    director2 = auth(client, "dr.majaliwa")
    assert client.post("/api/admin/demo-reset", headers=director2).status_code == 403


def test_tracking_overview(client):
    h = auth(client, "dr.majaliwa")
    r = client.get("/api/tracking/overview", headers=h)
    assert r.status_code == 200
    body = r.json()
    assert body["flight_ops_enabled"] is False
    assert len(body["aircraft"]) == 2
    active = next(a for a in body["aircraft"] if a["code"] == "PB001")
    assert active["status"] == "IN_FLIGHT" and active["mission"]["ref"] == "PB105" or active["mission"]["ref"] == "PB-105"
    assert active["route"]["origin"]["name"] == "Blood Bank (Blantyre)"
    assert active["payload_security"]["simulated"] is True
    assert "DEMO" in body["disclaimer"]
