"""API, database, permissions, workflow and safety tests for Penrose BloodlinkMw (DEMO data)."""
import os
from concurrent.futures import ThreadPoolExecutor

import pytest

from conftest import auth
from app.database import SessionLocal
from app.models import AuditLog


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
    ready = client.get("/api/ready")
    assert ready.status_code == 200 and ready.json()["database"] == "available"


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


def test_auth_options_hide_oidc_when_not_configured(client):
    assert client.get("/api/auth/options").json() == {
        "auth_mode": "local",
        "oidc_login_enabled": False,
        "oidc_configured": False,
    }
    assert client.get("/api/auth/oidc/login").status_code == 404


def test_oidc_mode_disables_local_password_login(client, monkeypatch):
    from app.routers import auth as auth_router

    monkeypatch.setattr(auth_router, "AUTH_MODE", "oidc")
    assert client.post("/api/auth/login", json={"username": "admin", "password": "demo1234"}).status_code == 403
    assert client.get("/api/auth/demo-accounts").status_code == 404


def test_oidc_callback_sets_cookie_session_for_prelinked_account(client, monkeypatch):
    from app.models import User
    from app.routers import auth as auth_router
    from app import security as security_module

    issuer = "https://id.example.test"
    subject = "provider-subject-callback"
    with SessionLocal() as db:
        user = db.query(User).filter(User.username == "dr.majaliwa").first()
        user.oidc_issuer = issuer
        user.oidc_subject = subject
        db.commit()
        user_id = user.id

    class MockOidcClient:
        async def authorize_access_token(self, _request):
            return {"userinfo": {"sub": subject}}

    monkeypatch.setattr(auth_router, "AUTH_MODE", "oidc")
    monkeypatch.setattr(auth_router, "OIDC_CONFIGURED", True)
    monkeypatch.setattr(auth_router, "OIDC_COOKIE_SECURE", False)
    monkeypatch.setattr(auth_router, "OIDC_ISSUER_URL", issuer)
    monkeypatch.setattr(auth_router.oauth, "bloodlink_oidc", MockOidcClient(), raising=False)
    monkeypatch.setattr(security_module, "AUTH_MODE", "oidc")
    client.cookies.clear()

    response = client.get("/api/auth/oidc/callback?code=mock&state=mock", follow_redirects=False)
    assert response.status_code == 303 and response.headers["location"] == "/"
    assert "blmw_session=" in response.headers["set-cookie"]
    assert "httponly" in response.headers["set-cookie"].lower()
    profile = client.get("/api/auth/me")
    assert profile.status_code == 200 and profile.json()["id"] == user_id
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer stale"}).status_code == 401
    assert client.post("/api/auth/logout").status_code == 403
    csrf = client.cookies.get("blmw_csrf")
    assert client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf}).status_code == 200
    client.cookies.clear()


def test_cookie_authenticated_writes_require_csrf_token(client):
    token = auth(client, "dr.majaliwa")["Authorization"].split(" ", 1)[1]
    cookie = f"blmw_session={token}; blmw_csrf=test-csrf-token"
    denied = client.post("/api/auth/logout", headers={"Cookie": cookie})
    assert denied.status_code == 403
    accepted = client.post(
        "/api/auth/logout",
        headers={"Cookie": cookie, "X-CSRF-Token": "test-csrf-token"},
    )
    assert accepted.status_code == 200


def test_login_rate_limit_persists_failed_attempts(client):
    from app.routers.auth import _attempt_count, _ip_fingerprint, _record_failed_login
    import time

    fingerprint = _ip_fingerprint("testclient")
    now = time.time()
    with SessionLocal() as db:
        for _ in range(5):
            _record_failed_login(db, fingerprint, now)
        assert _attempt_count(db, fingerprint, now) == 5
    blocked = client.post("/api/auth/login", json={"username": "dr.majaliwa", "password": "demo1234"})
    assert blocked.status_code == 429


def test_logout_revokes_existing_token(client):
    token = auth(client, "dr.majaliwa")["Authorization"].split(" ", 1)[1]
    headers = {"Authorization": f"Bearer {token}"}
    assert client.post("/api/auth/logout", headers=headers).status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 401


def test_admin_links_unique_oidc_identity_and_revokes_sessions(client, monkeypatch):
    from app.routers import admin as admin_router

    issuer = "https://id.example.test"
    monkeypatch.setattr(admin_router, "OIDC_ISSUER_URL", issuer)
    monkeypatch.setattr(admin_router, "OIDC_CONFIGURED", True)
    admin = auth(client, "admin")
    users = client.get("/api/admin/users", headers=admin).json()["users"]
    target = next(user for user in users if user["username"] == "dispatch")
    other = next(user for user in users if user["username"] == "aviation")
    old_session = auth(client, "dispatch")

    linked = client.put(
        f"/api/admin/users/{target['id']}/oidc-identity",
        json={"subject": "provider-subject-1"},
        headers=admin,
    )
    assert linked.status_code == 200 and linked.json()["oidc_linked"] is True
    assert client.get("/api/auth/me", headers=old_session).status_code == 401
    duplicate = client.put(
        f"/api/admin/users/{other['id']}/oidc-identity",
        json={"subject": "provider-subject-1"},
        headers=admin,
    )
    assert duplicate.status_code == 409
    monkeypatch.setattr(admin_router, "AUTH_MODE", "oidc")
    assert client.post("/api/admin/demo-reset", headers=admin).status_code == 409
    unlinked = client.delete(f"/api/admin/users/{target['id']}/oidc-identity", headers=admin)
    assert unlinked.status_code == 200 and unlinked.json()["oidc_linked"] is False


def test_audit_hash_chain_detects_tampering(client):
    headers = auth(client, "dr.majaliwa")
    initial = client.get("/api/admin/audit/integrity", headers=headers)
    assert initial.status_code == 200 and initial.json()["valid"] is True
    with SessionLocal() as db:
        entry = db.query(AuditLog).filter(AuditLog.entry_hash.is_not(None)).first()
        assert entry is not None
        entry.detail += " tampered"
        db.commit()
    result = client.get("/api/admin/audit/integrity", headers=headers)
    assert result.status_code == 200 and result.json()["valid"] is False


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
    competing = client.post("/api/delivery-requests", json={"hospital_id": "HOSP-ZOM", "product": "PRBC", "units_requested": 1}, headers=disp).json()
    assert client.post(f"/api/delivery-requests/{competing['ref']}/review", json={"decision": "APPROVED", "note": "stock checked"}, headers=lab).status_code == 200
    conflict = client.post("/api/missions", json={"request_ref": competing["ref"], "aircraft_id": "PB002"}, headers=disp)
    assert conflict.status_code == 409 and "already assigned to active mission" in conflict.json()["detail"]

    # permissions
    assert client.post(f"/api/missions/{ref}/approve", headers=disp).status_code == 403
    assert client.post(f"/api/missions/{ref}/approve", headers=director).status_code == 200

    # manifest: wrong compartment refused, right compartment accepted
    prbc = [u for u in client.get("/api/inventory?product=PRBC&status=AVAILABLE", headers=lab).json()["units"] if u["location_type"] == "BANK"][0]
    platelet = [u for u in client.get("/api/inventory?product=PLATELETS&status=AVAILABLE", headers=lab).json()["units"] if u["location_type"] == "BANK"][0]
    mismatch = client.post(f"/api/missions/{ref}/manifest", json={"units": [{"unit_ref": platelet["unit_code"], "compartment_code": "C2"}]}, headers=lab)
    assert mismatch.status_code == 409 and "does not match the requested product" in mismatch.json()["detail"]
    duplicate = client.post(
        f"/api/missions/{ref}/manifest",
        json={"units": [
            {"unit_ref": prbc["id"], "compartment_code": "C1"},
            {"unit_ref": prbc["unit_code"], "compartment_code": "C1"},
        ]},
        headers=lab,
    )
    assert duplicate.status_code == 422 and "listed twice" in duplicate.json()["detail"]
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


@pytest.mark.skipif(
    not os.environ.get("DATABASE_URL", "").startswith("postgresql"),
    reason="Row-lock concurrency behavior is validated on PostgreSQL.",
)
def test_concurrent_mission_assignment_cannot_double_book_aircraft(client):
    disp = auth(client, "dispatch")
    lab = auth(client, "lab.officer")
    avia = auth(client, "aviation")
    assert client.post("/api/demo/simulate/battery", json={"aircraft_id": "PB002", "battery_pct": 90}, headers=avia).status_code == 200
    refs = []
    for hospital_id in ("HOSP-ZOM", "HOSP-CHIR"):
        response = client.post(
            "/api/delivery-requests",
            json={"hospital_id": hospital_id, "product": "PRBC", "units_requested": 1},
            headers=disp,
        )
        assert response.status_code == 201, response.text
        request = response.json()
        refs.append(request["ref"])
        assert client.post(
            f"/api/delivery-requests/{request['ref']}/review",
            json={"decision": "APPROVED", "note": "Concurrency test"},
            headers=lab,
        ).status_code == 200

    def assign(request_ref: str):
        return client.post("/api/missions", json={"request_ref": request_ref, "aircraft_id": "PB002"}, headers=disp).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = list(pool.map(assign, refs))
    assert sorted(statuses) == [201, 409]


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
    alert_count = len(client.get("/api/alerts", headers=avia).json()["alerts"])
    duplicate_bad = client.post("/api/cold-chain/ingest", json={"sensor_id": "TMP-PB002-01", "temp_c": 14.5, "connected": True}, headers=avia)
    assert duplicate_bad.status_code == 200 and duplicate_bad.json()["alert_created"] is False
    assert len(client.get("/api/alerts", headers=avia).json()["alerts"]) == alert_count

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
    assert body["model_type"] == "RULE_BASED_ADVISORY"
    assert body["trained_predictive_model_available"] is False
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



def test_hospital_clinician_cannot_read_another_hospitals_unit_detail(client):
    clinician = auth(client, "qech.clinician")
    blood_bank = auth(client, "lab.officer")
    all_units = client.get("/api/inventory", headers=blood_bank).json()["units"]
    other_hospital_unit = next(u for u in all_units if u["location_id"] == "HOSP-CHIR")
    own_hospital_unit = next(u for u in all_units if u["location_id"] == "HOSP-QECH")

    denied = client.get(f"/api/inventory/{other_hospital_unit['unit_code']}", headers=clinician)
    assert denied.status_code == 404
    allowed = client.get(f"/api/inventory/{own_hospital_unit['unit_code']}", headers=clinician)
    assert allowed.status_code == 200
    assert allowed.json()["unit"]["location_id"] == "HOSP-QECH"


# ------------------------------------------------------------------ evidence and readiness
def test_operational_evidence_apis_are_explicitly_non_authorising(client):
    admin = auth(client, "admin")
    devices = client.get("/api/evidence/devices", headers=admin)
    assert devices.status_code == 200
    registered = client.post("/api/evidence/devices", headers=admin, json={
        "device_type": "TEMPERATURE", "manufacturer": "Test Instruments",
        "model": "T-100", "serial_number": "TEST-SENSOR-001",
        "adapter_name": "test-adapter", "data_source": "SIMULATED",
    })
    assert registered.status_code == 201
    assert registered.json()["physical_integration"] is False
    rejected = client.post("/api/evidence/devices", headers=admin, json={
        "device_type": "TEMPERATURE", "serial_number": "PHYSICAL-SENSOR-001",
        "data_source": "HARDWARE",
    })
    assert rejected.status_code == 423

    missions = client.get("/api/missions", headers=admin).json()["missions"]
    mission_ref = missions[0]["ref"]
    assessment = client.post(f"/api/evidence/missions/{mission_ref}/readiness", headers=admin)
    assert assessment.status_code == 200
    body = assessment.json()
    assert body["overall_status"] in {"BLOCKED", "NOT_VERIFIED", "SOFTWARE_CHECKS_PASS"}
    assert body["authorises_dispatch"] is False
    assert body["authorises_flight"] is False
    assert any(c["status"] == "NOT_VERIFIED" for c in body["checks"])
    latest = client.get(f"/api/evidence/missions/{mission_ref}/readiness", headers=admin)
    assert latest.status_code == 200 and latest.json()["authorises_flight"] is False


def test_blood_unit_custody_events_are_traceable_and_scoped(client):
    admin = auth(client, "admin")
    units = client.get("/api/inventory", headers=admin).json()["units"]
    unit = units[0]
    packed = client.post("/api/evidence/custody", headers=admin, json={
        "unit_ref": unit["unit_code"], "event_type": "PACKED",
        "facility_id": "BANK-BT", "note": "Test pack event",
    })
    assert packed.status_code == 201
    created = client.post("/api/evidence/custody", headers=admin, json={
        "unit_ref": unit["unit_code"], "event_type": "SEALED",
        "facility_id": "BANK-BT", "seal_id": "SEAL-TEST-001",
        "evidence": {"seal_intact": True, "source": "test"},
        "note": "Test custody evidence",
    })
    assert created.status_code == 201
    history = client.get(f"/api/evidence/custody/{unit['unit_code']}", headers=admin)
    assert history.status_code == 200
    assert history.json()["events"][-1]["seal_id"] == "SEAL-TEST-001"
    clinician = auth(client, "qech.clinician")
    other = next(u for u in units if u["location_id"] == "HOSP-CHIR")
    assert client.get(f"/api/evidence/custody/{other['unit_code']}", headers=clinician).status_code == 404


def test_new_unit_requires_recorded_screening_and_release_before_manifest(client):
    officer = auth(client, "lab.officer")
    created = client.post("/api/inventory", headers=officer, json={
        "product": "PRBC", "blood_group": "O+", "days_to_expiry": 20,
        "note": "Release workflow regression test",
    })
    assert created.status_code == 201, created.text
    ref = created.json()["unit_code"]
    assert created.json()["release_status"] == "NOT_RELEASED"

    denied = client.post(f"/api/inventory/{ref}/release", headers=officer)
    assert denied.status_code == 409

    quality = client.patch(f"/api/inventory/{ref}/quality", headers=officer, json={
        "screening_status": "PASS", "quality_control_status": "PASS",
        "donation_id": "DON-TEST-01", "component_id": "COMP-TEST-01",
        "collection_site_id": "BANK-BT", "collection_method": "WHOLE_BLOOD",
        "processing_details": "Synthetic test record",
    })
    assert quality.status_code == 200, quality.text
    released = client.post(f"/api/inventory/{ref}/release", headers=officer)
    assert released.status_code == 200
    assert released.json()["release_status"] == "RELEASED"
    assert released.json()["released_by"]


def test_temperature_excursion_requires_recorded_human_review(client):
    admin = auth(client, "admin")
    overview = client.get("/api/cold-chain", headers=admin)
    assert overview.status_code == 200
    compartment_id = overview.json()["compartments"][0]["id"]
    created = client.post(f"/api/evidence/compartments/{compartment_id}/excursions", headers=admin, json={
        "started_at": "2026-12-19T10:00:00Z", "ended_at": "2026-12-19T10:15:00Z",
        "min_temp_c": 1.0, "max_temp_c": 9.0, "cumulative_minutes": 15,
        "evidence": {"source": "test"},
    })
    assert created.status_code == 201
    assert created.json()["disposition"] == "PENDING_CLINICAL_REVIEW"
    reviewed = client.patch(f"/api/evidence/excursions/{created.json()['id']}/review", headers=admin, json={
        "disposition": "QUARANTINE", "review_reference": "TRANSFUSION-REVIEW-TEST",
        "note": "Synthetic review record; no unit is automatically released.",
    })
    assert reviewed.status_code == 200
    assert reviewed.json()["automated_unit_release"] is False


def test_aircraft_readiness_metadata_requires_documentary_references(client):
    aviation = auth(client, "aviation")
    denied = client.patch("/api/aircraft/PB001", headers=aviation, json={
        "approval_status": "VERIFIED",
    })
    assert denied.status_code == 422
    updated = client.patch("/api/aircraft/PB001", headers=aviation, json={
        "registration_number": "DEMO-REG-001",
        "registration_evidence_ref": "TEST-REG-DOCUMENT-001",
        "approval_status": "VERIFIED",
        "approval_evidence_ref": "TEST-APPROVAL-DOCUMENT-001",
        "maintenance_status": "SERVICEABLE",
        "maintenance_evidence_ref": "TEST-MAINTENANCE-RELEASE-001",
        "battery_health_pct": 95,
        "battery_health_evidence_ref": "TEST-BATTERY-TEST-001",
        "max_payload_g": 1500,
        "payload_limit_evidence_ref": "TEST-PAYLOAD-DOC-001",
        "max_range_km": 40,
    })
    assert updated.status_code == 200, updated.text
    assert updated.json()["approval_status"] == "VERIFIED"
    assert updated.json()["approval_evidence_ref"] == "TEST-APPROVAL-DOCUMENT-001"


def test_compartment_calibration_requires_documentary_evidence(client):
    admin = auth(client, "admin")
    overview = client.get("/api/cold-chain", headers=admin).json()
    compartment_id = overview["compartments"][0]["id"]
    denied = client.patch(f"/api/cold-chain/{compartment_id}/evidence", headers=admin, json={
        "calibration_status": "VALID",
    })
    assert denied.status_code == 422
    updated = client.patch(f"/api/cold-chain/{compartment_id}/evidence", headers=admin, json={
        "sensor_manufacturer": "Test Sensor Co", "sensor_serial": "CAL-TEST-01",
        "sensor_firmware": "1.0.0", "calibration_status": "VALID",
        "calibration_certificate": "CAL-CERT-TEST-001",
        "calibrated_at": "2026-12-01T10:00:00Z",
        "calibration_due_at": "2027-12-01T10:00:00Z",
        "power_status": "OPERATIONAL", "agitation_status": "NOT_APPLICABLE",
    })
    assert updated.status_code == 200, updated.text
    assert updated.json()["calibration_status"] == "VALID"
    assert updated.json()["calibration_certificate"] == "CAL-CERT-TEST-001"


# ------------------------------------------------------------------ mobile phone pairing
def test_mobile_phone_pairing_relays_sensor_telemetry_to_authenticated_dashboard(client):
    from urllib.parse import parse_qs, urlsplit

    dashboard_headers = auth(client, "dr.majaliwa")
    created = client.post("/api/mobile-pairing/create", headers=dashboard_headers)
    assert created.status_code == 200, created.text
    body = created.json()
    assert body["qr_svg_data"].startswith("data:image/svg+xml;base64,")
    code = parse_qs(urlsplit(body["connect_url"]).fragment)["code"][0]

    connected = client.post("/api/mobile-pairing/connect", json={
        "pairing_code": code, "device_label": "Android field phone",
    })
    assert connected.status_code == 200, connected.text
    phone_token = connected.json()["device_token"]
    phone_headers = {"Authorization": f"Bearer {phone_token}"}

    sample = {
        "latitude": -15.7861, "longitude": 35.0058, "altitude_m": 1024.5,
        "horizontal_accuracy_m": 6.0, "vertical_accuracy_m": 12.0,
        "speed_mps": 1.2, "gps_heading_deg": 90.0, "device_heading_deg": 88.0,
        "pitch_deg": 2.0, "roll_deg": -1.0, "captured_at_ms": int(__import__("time").time() * 1000),
    }
    sent = client.post("/api/mobile-pairing/telemetry", json=sample, headers=phone_headers)
    assert sent.status_code == 200, sent.text

    status = client.get(f"/api/mobile-pairing/{body['pair_id']}", headers=dashboard_headers)
    assert status.status_code == 200
    assert status.json()["connected"] is True
    assert status.json()["device_label"] == "Android field phone"
    assert status.json()["latest"]["latitude"] == sample["latitude"]
    assert status.json()["sample_count"] == 1

    reused = client.post("/api/mobile-pairing/connect", json={"pairing_code": code})
    assert reused.status_code == 410
    assert client.post("/api/mobile-pairing/telemetry", json=sample).status_code == 401


def test_mobile_pairing_dashboard_endpoints_require_authentication(client):
    assert client.post("/api/mobile-pairing/create").status_code == 401
    assert client.get("/api/mobile-pairing/not-a-session").status_code == 401
