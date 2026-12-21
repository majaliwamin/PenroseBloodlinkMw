"""Regression coverage for public, read-only demo mode and the private default."""
import os
import subprocess
import sys

from sqlalchemy import select, func

from app import main, security
from app.database import SessionLocal
from app.models import AuditLog
from app.routers import auth, reports
from conftest import auth as authenticated_headers


def test_public_demo_is_read_only_and_ignores_admin_tokens(client, monkeypatch):
    admin = authenticated_headers(client, "admin")
    for module in (main, security, auth, reports):
        monkeypatch.setattr(module, "AUTH_MODE", "public_demo")
    assert client.get("/api/auth/options").json()["auth_mode"] == "public_demo"
    for headers in ({}, admin):
        me = client.get("/api/auth/me", headers=headers)
        assert me.status_code == 200
        assert me.json()["username"] == "visitor"
        assert me.json()["role"] == "auditor"
        assert client.get("/api/admin/users", headers=headers).status_code == 403
        for path in ("/api/auth/login", "/api/auth/logout", "/api/admin/demo-reset",
                     "/api/inventory", "/api/alerts/read-all", "/api/demo/simulate/battery"):
            assert client.post(path, json={}, headers=headers).status_code == 403
        for method in ("PUT", "PATCH", "DELETE"):
            assert client.request(method, "/api/admin/users/anything", headers=headers).status_code == 403
    assert client.get("/api/auth/demo-accounts").status_code == 404
    assert client.get("/api/auth/oidc/login", follow_redirects=False).status_code == 404
    assert client.get("/api/auth/oidc/callback", follow_redirects=False).status_code == 404
    for path in ("dashboard", "inventory", "delivery-requests", "missions", "tracking/overview",
                 "cold-chain", "hospitals", "aircraft", "ai/insights", "reports/summary",
                 "admin/settings", "admin/audit", "admin/open-questions", "alerts"):
        response = client.get("/api/" + path)
        assert response.status_code == 200, (path, response.text)
    with SessionLocal() as db:
        before = db.scalar(select(func.count()).select_from(AuditLog))
    for kind in ("inventory", "missions", "alerts", "audit"):
        assert client.get("/api/reports/export", params={"type": kind}).status_code == 200
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(AuditLog)) == before
    health = client.get("/api/health").json()
    assert health["demo_mode"] and not health["flight_ops_enabled"] and not health["real_blood_transport_enabled"]


def test_public_demo_database_is_isolated():
    env = {**os.environ, "AUTH_MODE": "public_demo", "DATABASE_URL": "postgresql://not-used/real-data"}
    subprocess.run([sys.executable, "-c",
                    "from pathlib import Path; from app.config import DATABASE_URL, _PUBLIC_DEMO_DIR; "
                    "assert DATABASE_URL.startswith('sqlite:///'); "
                    "assert Path(_PUBLIC_DEMO_DIR.name).as_posix() in DATABASE_URL; "
                    "assert 'real-data' not in DATABASE_URL"], env=env, check=True)



def test_development_mode_uses_synthetic_admin_and_allows_demo_writes(client, monkeypatch):
    for module in (main, security, auth, reports):
        monkeypatch.setattr(module, "AUTH_MODE", "development")

    options = client.get("/api/auth/options")
    assert options.status_code == 200 and options.json()["auth_mode"] == "development"
    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["username"] == "developer"
    assert me.json()["role"] == "admin"
    assert me.json()["role_label"] == "Development Mode · Synthetic Admin"

    created = client.post("/api/inventory", json={"product": "PRBC", "blood_group": "O+"})
    assert created.status_code == 201, created.text
    assert client.get("/api/admin/users").status_code == 200
    assert client.post("/api/auth/login", json={"username": "admin", "password": "demo1234"}).status_code == 403


def test_development_mode_uses_an_isolated_sqlite_database():
    env = {**os.environ, "AUTH_MODE": "development", "DATABASE_URL": "postgresql://not-used/real-data"}
    subprocess.run([sys.executable, "-c",
                    "from pathlib import Path; from app.config import DATABASE_URL, _PUBLIC_DEMO_DIR; "
                    "assert DATABASE_URL.startswith('sqlite:///'); "
                    "assert Path(_PUBLIC_DEMO_DIR.name).as_posix() in DATABASE_URL; "
                    "assert 'real-data' not in DATABASE_URL"], env=env, check=True)
