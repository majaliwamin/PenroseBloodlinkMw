import os, sys, pathlib

# isolated test DB per run
db_path = pathlib.Path(__file__).resolve().parents[1] / "test_bloodlink.db"
if db_path.exists():
    try: db_path.unlink()
    except Exception: pass
os.environ["DATABASE_URL"] = f"sqlite:///{db_path.as_posix()}"

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient
from app.main import app

# Use context manager so FastAPI startup/shutdown events run (creates tables + seeds demo data).
_client_cm = TestClient(app)
client = _client_cm.__enter__()

import atexit
atexit.register(lambda: _client_cm.__exit__(None, None, None))


def login(username="dr.majaliwa", password="demo1234"):
    r = client.post("/api/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_login_and_me():
    token = login()
    r = client.get("/api/auth/me", headers=auth(token))
    assert r.status_code == 200
    assert r.json()["username"] == "dr.majaliwa"


def test_dashboard_summary():
    token = login()
    r = client.get("/api/dashboard/summary", headers=auth(token))
    assert r.status_code == 200
    data = r.json()
    assert data["demo_mode"] is True
    assert "kpis" in data
    assert data["kpis"]["total_drones"] >= 2
    assert len(data["inventory"]) == 4


def test_inventory_list_and_create():
    token = login()
    r = client.get("/api/inventory/units", headers=auth(token))
    assert r.status_code == 200
    assert len(r.json()) > 0
    r2 = client.post("/api/inventory/units", headers=auth(token), json={
        "unit_code":"TEST-PRBC-999","product_type":"PRBC","blood_group":"O+","rh":"+","volume_ml":450,"status":"available","is_demo":True,"notes":"test"
    })
    assert r2.status_code == 200
    assert r2.json()["unit_code"] == "TEST-PRBC-999"


def test_requests_create_and_list():
    token = login()
    r = client.get("/api/hospitals", headers=auth(token))
    hid = r.json()[0]["id"]
    r2 = client.post("/api/requests", headers=auth(token), json={
        "requesting_hospital_id": hid, "product_type":"PRBC","blood_group":"O+","quantity_units":1,"priority":"urgent","requested_by":"test","is_demo":True
    })
    assert r2.status_code == 200
    assert r2.json()["status"] == "pending"
    r3 = client.get("/api/requests", headers=auth(token))
    assert r3.status_code == 200


def test_missions_create_and_transition():
    token = login()
    ac = client.get("/api/aircraft", headers=auth(token)).json()[0]
    r = client.post("/api/missions", headers=auth(token), json={
        "aircraft_id": ac["id"], "origin_name":"Blood Bank (Central)", "destination_name":"MUST Teaching Hospital", "status":"planned","priority":"routine","distance_km":10,"eta_minutes":20,"payload_description":"DEMO","is_demo":True
    })
    assert r.status_code == 200
    mid = r.json()["id"]
    r2 = client.patch(f"/api/missions/{mid}/status?status=in_progress", headers=auth(token))
    assert r2.status_code == 200
    assert r2.json()["status"] == "in_progress"


def test_cold_chain_and_simulation():
    token = login()
    r = client.get("/api/cold-chain/compartments", headers=auth(token))
    assert r.status_code == 200
    comps = r.json()
    assert len(comps) >= 2
    cid = comps[0]["id"]
    r2 = client.post(f"/api/cold-chain/compartments/{cid}/simulate?mode=breach_high", headers=auth(token))
    assert r2.status_code == 200
    assert r2.json()["status"] == "breach"


def test_alerts_ack_resolve():
    token = login()
    r = client.get("/api/alerts", headers=auth(token))
    assert r.status_code == 200
    aid = r.json()[0]["id"]
    r2 = client.patch(f"/api/alerts/{aid}/ack", headers=auth(token))
    assert r2.status_code == 200
    assert r2.json()["status"] == "acknowledged"


def test_ai_reports_admin():
    token = login()
    assert client.get("/api/ai/insights", headers=auth(token)).status_code == 200
    assert client.get("/api/reports/summary", headers=auth(token)).status_code == 200
    admin_token = login("admin","admin1234")
    r = client.get("/api/admin/config", headers=auth(admin_token))
    assert r.status_code == 200
    assert r.json()["ai_mode"] == "advisory_only"
    assert r.json()["real_dispatch_enabled"] is False


def test_rbac_forbidden_for_viewer_style():
    token = login("dr.majaliwa","demo1234")
    r = client.get("/api/admin/users", headers=auth(token))
    assert r.status_code == 403
