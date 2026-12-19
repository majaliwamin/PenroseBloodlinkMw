"""Live smoke test for a running Penrose BloodlinkMw server.

Usage (from the repository root):
    penrose-bloodlinkmw/backend/.venv/Scripts/python.exe penrose-bloodlinkmw/scripts/smoke.py [base_url]

Default base_url: http://127.0.0.1:8010
The script only reads data and calls DEMO simulation / blocked endpoints. It never touches anything real.
"""
import json
import sys
import urllib.error
import urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8010").rstrip("/")
CHECKS = []


def call(method: str, path: str, token: str | None = None, body: dict | None = None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Accept", "application/json")
    if data is not None:
        req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            raw = res.read().decode("utf-8", "replace")
            ctype = res.headers.get("Content-Type", "")
            return res.status, (json.loads(raw) if "json" in ctype and raw else raw)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, raw


def check(name: str, ok: bool, detail: str = ""):
    CHECKS.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f" -- {detail}" if detail and not ok else ""))


def login(username: str, password: str = "demo1234"):
    status, data = call("POST", "/api/auth/login", body={"username": username, "password": password})
    assert status == 200, (username, status, data)
    return data["token"], data["user"]


def main():
    status, health = call("GET", "/api/health")
    check("health ok and DEMO flags off", status == 200 and health.get("demo_mode") is True and health.get("flight_ops_enabled") is False and health.get("real_blood_transport_enabled") is False and health.get("ai_advisory_only") is True, str(health))
    status, readiness = call("GET", "/api/ready")
    check("database readiness", status == 200 and readiness.get("database") == "available", str(readiness))

    status, html = call("GET", "/")
    check("SPA index served", status == 200 and "<div id=\"root\">" in str(html), f"status {status}")
    status, html = call("GET", "/cold-chain")
    check("SPA fallback for client route", status == 200 and "<div id=\"root\">" in str(html), f"status {status}")
    status, _ = call("GET", "/map-terrain.svg")
    check("map asset served", status == 200, f"status {status}")

    # Unauthenticated access is refused.
    status, _ = call("GET", "/api/dashboard")
    check("dashboard requires auth (401)", status == 401, f"status {status}")

    tok, user = login("dr.majaliwa")
    check("control director login", user["role"] == "control_director" and user["display_name"] == "Dr. Majaliwa", str(user))

    # ---- Dashboard reference values ----
    status, d = call("GET", "/api/dashboard", tok)
    check("dashboard 200", status == 200, f"status {status}")
    kpis = d.get("kpis", {})
    texts = json.dumps(kpis)
    check("KPI blood inventory 24 (+2)", kpis.get("inventory", {}).get("value") == 24 and kpis.get("inventory", {}).get("delta") == 2, texts[:200])
    check("KPI active missions 1 of 2", kpis.get("active_missions", {}).get("value") == 1 and kpis.get("active_missions", {}).get("of") == 2, texts[:300])
    check("KPI completed today 3 (+1)", kpis.get("completed_today", {}).get("value") == 3 and kpis.get("completed_today", {}).get("delta") == 1, texts[:400])
    check("KPI partner hospitals 6 all connected", kpis.get("partner_hospitals", {}).get("value") == 6 and kpis.get("partner_hospitals", {}).get("connected") == 6, texts[:500])
    inv = {r["product"]: r["available"] for r in d.get("inventory_table", [])}
    check("inventory table 14/8/12/6", inv == {"PRBC": 14, "PLATELETS": 8, "PLASMA": 12, "WHOLE_BLOOD": 6}, str(inv))
    recent = [(m["ref"], m["origin_short"], m["destination_short"], m["time_label"]) for m in d.get("recent_missions", [])]
    check("recent missions order and short labels", [r[0] for r in recent] == ["PB-104", "PB-103", "PB-102", "PB-101"] and recent[0][1:] == ("Blood Bank", "QECH", recent[0][3]) and ":" in recent[0][3] and all(r[3] == "Yesterday" for r in recent[2:]) and ("MUST", "Chiradzulu") == recent[1][1:3], str(recent))
    active = d.get("active_mission") or {}
    check("active mission PB-105 PB001 eta 12", active.get("ref") == "PB-105" and active.get("aircraft_code") == "PB001" and active.get("eta_min") == 12 and active.get("distance_km") == 8.6, str(active)[:200])
    cold = (d.get("cold_chain") or {}).get("compartments", [])
    cold_temps = sorted(round(c["current_temp_c"], 1) for c in cold[:2])
    check("cold chain shows RBC 4.1 and Platelets 22.8", cold_temps == [4.1, 22.8] and d["cold_chain"].get("all_normal") is True, str(cold_temps))
    alerts = d.get("alerts", [])
    check("4 alerts, 2 unread", len(alerts) == 4 and sum(1 for a in alerts if not a.get("read")) == 2, str([(a.get("title"), a.get("read")) for a in alerts]))

    # ---- Every module's main read endpoint ----
    for name, path in [
        ("inventory", "/api/inventory"), ("delivery requests", "/api/delivery-requests"), ("missions", "/api/missions"),
        ("tracking", "/api/tracking/overview"), ("cold chain", "/api/cold-chain"), ("hospitals", "/api/hospitals"),
        ("aircraft", "/api/aircraft"), ("aircraft adapters", "/api/aircraft/adapters"), ("ai insights", "/api/ai/insights"),
        ("reports summary", "/api/reports/summary"), ("admin audit", "/api/admin/audit"), ("admin settings", "/api/admin/settings"),
        ("admin roles", "/api/admin/roles"), ("open questions", "/api/admin/open-questions"), ("alerts", "/api/alerts"),
    ]:
        status, _ = call("GET", path, tok)
        check(f"GET {path} ({name})", status == 200, f"status {status}")

    status, integrity = call("GET", "/api/admin/audit/integrity", tok)
    check("audit hash chain valid", status == 200 and integrity.get("valid") is True, str(integrity))

    status, csv = call("GET", "/api/reports/export?type=inventory", tok)
    check("CSV export", status == 200 and "unit" in str(csv).splitlines()[0].lower(), f"status {status}")

    # ---- AI is advisory only ----
    status, ai = call("GET", "/api/ai/insights", tok)
    keys = [i["key"] for i in ai.get("insights", [])]
    check("AI advisory_only + demo basis", ai.get("advisory_only") is True and ai.get("data_basis") == "DEMO data" and bool(ai.get("disclaimer")), str(ai)[:160])
    check("AI covers forecast/shortage/expiry/delivery/cold/maintenance/ops", any(k.startswith("demand") for k in keys) and any(k.startswith("shortage") for k in keys) and any(k.startswith("expiry") for k in keys) and any(k.startswith("delivery") for k in keys) and any(k.startswith("cold") for k in keys) and any(k.startswith("maintenance") for k in keys) and any(k.startswith("ops") for k in keys), str(keys))
    status, _ = call("POST", "/api/ai/insights", tok)
    check("AI has no write endpoint on /insights (405)", status == 405, f"status {status}")

    # ---- Real flight operations are blocked ----
    atok, _ = login("aviation")
    status, body = call("POST", "/api/missions/PB-105/launch", atok)
    check("mission launch blocked (423 REAL_FLIGHT_OPS_DISABLED)", status == 423 and "REAL_FLIGHT_OPS_DISABLED" in json.dumps(body), f"{status} {body}")
    status, body = call("POST", "/api/aircraft/PB001/command", atok, {"command": "ARM"})
    check("aircraft command blocked (423)", status == 423 and "REAL_FLIGHT_OPS_DISABLED" in json.dumps(body), f"{status} {body}")
    status, body = call("POST", "/api/missions/PB-105/launch", tok)
    check("launch not available to control director role (403)", status == 403, f"{status} {body}")

    # ---- RBAC ----
    status, _ = call("GET", "/api/admin/users", tok)
    check("control director cannot list admin users (403)", status == 403, f"status {status}")
    status, _ = call("POST", "/api/inventory", tok, {"product": "PRBC", "blood_group": "O+"})
    check("control director cannot register blood unit (403)", status == 403, f"status {status}")
    htok, _ = login("qech.clinician")
    status, reqs = call("GET", "/api/delivery-requests", htok)
    check("clinician sees own hospital requests only", status == 200 and all(r["hospital_id"] == "HOSP-QECH" for r in reqs.get("items", reqs if isinstance(reqs, list) else [])), f"status {status}")
    status, _ = call("GET", "/api/admin/audit", htok)
    check("clinician cannot read audit (403)", status == 403, f"status {status}")
    status, _ = call("GET", "/api/reports/summary", htok)
    check("clinician cannot read reports (403)", status == 403, f"status {status}")

    # ---- DEMO cold-chain fault simulation: disconnect -> alert -> reconnect ----
    status, comps = call("GET", "/api/cold-chain", tok)
    clist = comps["compartments"]
    c2 = next((c for c in clist if c["id"] == "PB001-C2"), None)
    check("compartment PB001-C2 present with sensor TMP-PB001-02", c2 is not None and c2.get("sensor_id") == "TMP-PB001-02" and c2.get("product") == "PLATELETS", str(c2)[:160])
    status, res = call("POST", "/api/demo/simulate/coldchain", atok, {"compartment_id": "PB001-C2", "mode": "abnormal"})
    check("DEMO high-temperature simulation accepted", status == 200, f"{status} {res}")
    status, comps = call("GET", "/api/cold-chain", tok)
    c2 = next(c for c in comps["compartments"] if c["id"] == "PB001-C2")
    check("Platelet compartment flagged out of range after high simulation", c2.get("within_range") is False or c2.get("status") not in ("NORMAL", "OK"), str({k: c2.get(k) for k in ("current_temp_c", "status", "within_range", "sensor_connected")}))
    status, res = call("POST", "/api/demo/simulate/coldchain", atok, {"compartment_id": "PB001-C2", "mode": "disconnect"})
    status, comps = call("GET", "/api/cold-chain", tok)
    c2 = next(c for c in comps["compartments"] if c["id"] == "PB001-C2")
    check("sensor disconnect state visible", c2.get("sensor_connected") in (0, False), str({k: c2.get(k) for k in ("sensor_connected", "status")}))
    status, res = call("POST", "/api/demo/simulate/coldchain", atok, {"compartment_id": "PB001-C2", "mode": "normal"})
    check("DEMO restore normal accepted", status == 200, f"{status} {res}")

    # ---- seed data sanity ----
    status, inv_all = call("GET", "/api/inventory", tok)
    units = inv_all["units"]
    has_ref = all(u.get("ref") or u.get("unit_ref") or u.get("id") for u in units)
    check("inventory has >= 40 units with traceable refs", len(units) >= 40 and has_ref, f"{len(units)} units; sample keys {sorted(units[0].keys())[:8] if units else []}")

    # ---- demo reset last, to leave the demo in its clean state ----
    atok2, _ = login("admin")
    status, res = call("POST", "/api/admin/demo-reset", atok2)
    check("admin DEMO reset", status == 200, f"{status} {res}")
    tok, _ = login("dr.majaliwa")
    status, d = call("GET", "/api/dashboard", tok)
    check("dashboard clean again after reset", status == 200 and d["kpis"]["completed_today"]["value"] == 3 and sum(1 for a in d["alerts"] if not a.get("read")) == 2, str(d.get("kpis", {}).get("completed_today")))
    status, _ = call("POST", "/api/auth/logout", tok)
    check("logout revokes bearer token", status == 200, f"status {status}")
    status, _ = call("GET", "/api/auth/me", tok)
    check("revoked bearer token rejected", status == 401, f"status {status}")

    failed = [c for c in CHECKS if not c[1]]
    print(f"\n{len(CHECKS) - len(failed)}/{len(CHECKS)} checks passed")
    if failed:
        print("FAILED:")
        for name, _, detail in failed:
            print(f" - {name}: {detail}")
        sys.exit(1)


if __name__ == "__main__":
    main()
