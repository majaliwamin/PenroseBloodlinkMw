"""Penrose BloodlinkMw — FastAPI application entry point.

Run locally:
    .venv/Scripts/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
"""
import logging
import re
import os
import time
import uuid
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException
from fastapi import Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.sessions import SessionMiddleware
from starlette.middleware.gzip import GZipMiddleware
from sqlalchemy import text

from .config import (
    APP_NAME, APP_VERSION, AUTH_MODE, CORS_ORIGINS, DB_TARGET, DEMO_MODE, FLIGHT_OPS_ENABLED, FRONTEND_DIST,
    OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_CONFIGURED, OIDC_COOKIE_SECURE, OIDC_ISSUER_URL, OIDC_REDIRECT_URI,
    REAL_BLOOD_TRANSPORT_ENABLED, SECRET_KEY,
)
from .database import SessionLocal, engine
from .migrate import run_migrations
from .routers import (
    admin, ai, aircraft, alerts, auth, coldchain, dashboard, demo, hospitals, inventory, missions, reports,
    requests, tracking, garage, evidence, mobile_pairing,
)
from .seed import ensure_seed, reanchor_demo

log = logging.getLogger("bloodlinkmw")


class FingerprintedAssets(StaticFiles):
    """Cache only Vite content-hashed assets; never cache HTML or API responses."""
    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        if response.status_code in (200, 304) and re.search(r"-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$", path):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response



@asynccontextmanager
async def lifespan(_app: FastAPI):
    database_url = os.environ.get("DATABASE_URL", "") if AUTH_MODE not in {"public_demo", "development"} else ""
    known_demo_secrets = {
        "bloodlinkmw-demo-secret-change-in-production",
        "replace-with-at-least-32-random-bytes",
    }
    oidc_values_present = any(os.environ.get(key) for key in (
        "OIDC_ISSUER_URL", "OIDC_CLIENT_ID", "OIDC_CLIENT_SECRET", "OIDC_REDIRECT_URI",
    ))
    if AUTH_MODE not in {"local", "oidc", "public_demo", "development"}:
        raise RuntimeError("AUTH_MODE must be local, oidc, public_demo or development.")
    if AUTH_MODE in {"public_demo", "development"} and (
        not DEMO_MODE or FLIGHT_OPS_ENABLED or REAL_BLOOD_TRANSPORT_ENABLED or oidc_values_present
    ):
        raise RuntimeError("Public DEMO and development modes require synthetic data, disabled real operations and no OIDC configuration.")
    if oidc_values_present and not OIDC_CONFIGURED:
        raise RuntimeError("Configure all OIDC_ISSUER_URL, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET and OIDC_REDIRECT_URI values.")
    if AUTH_MODE == "oidc":
        if not OIDC_CONFIGURED:
            raise RuntimeError("AUTH_MODE=oidc requires complete OIDC provider configuration.")
        if len(SECRET_KEY) < 32 or SECRET_KEY in known_demo_secrets:
            raise RuntimeError("OIDC requires a unique BLOODLINK_SECRET of at least 32 characters.")
        if not OIDC_COOKIE_SECURE and not OIDC_REDIRECT_URI.startswith(("http://localhost", "http://127.0.0.1")):
            raise RuntimeError("OIDC_COOKIE_SECURE may be disabled only for a localhost callback URI.")
        issuer = urlsplit(OIDC_ISSUER_URL)
        callback = urlsplit(OIDC_REDIRECT_URI)
        if (
            not issuer.netloc or issuer.scheme not in {"https", "http"} or issuer.username or issuer.password
            or issuer.query or issuer.fragment
        ):
            raise RuntimeError("OIDC_ISSUER_URL must be an absolute URL (HTTPS except for localhost).")
        if (
            not callback.netloc or callback.scheme not in {"https", "http"} or callback.username or callback.password
            or callback.query or callback.fragment
        ):
            raise RuntimeError("OIDC_REDIRECT_URI must be an absolute URL (HTTPS except for localhost).")
        if issuer.scheme != "https" and issuer.hostname not in {"localhost", "127.0.0.1"}:
            raise RuntimeError("OIDC issuer URLs must use HTTPS outside localhost.")
        if callback.scheme != "https" and callback.hostname not in {"localhost", "127.0.0.1"}:
            raise RuntimeError("OIDC callback URLs must use HTTPS outside localhost.")
    if AUTH_MODE not in {"public_demo", "development"}:
        if len(SECRET_KEY) < 32 or SECRET_KEY in known_demo_secrets:
            raise RuntimeError("Set BLOODLINK_SECRET to a unique random value of at least 32 characters for this auth mode.")
    if database_url.startswith("postgresql"):
        if not os.environ.get("CORS_ORIGINS", "").strip():
            raise RuntimeError("Set CORS_ORIGINS explicitly for PostgreSQL deployments.")
    applied = run_migrations(engine)
    if applied:
        log.info("Applied migrations: %s", ", ".join(applied))
    with SessionLocal() as db:
        if ensure_seed(db):
            log.info("DEMO data seeded.")
        elif reanchor_demo(db):
            log.info("DEMO event times re-anchored to the current time.")
    yield


def create_app() -> FastAPI:
    app = FastAPI(
        title=APP_NAME,
        version=APP_VERSION,
        description=(
            "Penrose BloodlinkMw — Intelligent Medical Aerial Logistics. DEMO data only. "
            "Real flights and real blood transport are disabled. AI is advisory only."
        ),
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    if AUTH_MODE == "oidc" and OIDC_CONFIGURED:
        app.add_middleware(
            SessionMiddleware,
            secret_key=SECRET_KEY,
            session_cookie="blmw_oidc_state",
            max_age=600,
            same_site="lax",
            https_only=OIDC_COOKIE_SECURE,
        )

    @app.middleware("http")
    async def request_observability(request: Request, call_next):
        try:
            request_id = str(uuid.UUID(request.headers.get("x-request-id", "")))
        except ValueError:
            request_id = str(uuid.uuid4())
        started = time.perf_counter()
        if AUTH_MODE == "public_demo" and request.method not in {"GET", "HEAD", "OPTIONS"}:
            response = JSONResponse({"detail": "Public DEMO is read-only."}, status_code=403)
        else:
            response = await call_next(request)
        elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
        response.headers["x-request-id"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=()"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; "
            "script-src 'self' https://cdn.jsdelivr.net; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net; "
            "font-src 'self' https://fonts.gstatic.com data:; "
            "img-src 'self' data: blob: https:; "
            "connect-src 'self'; "
            "worker-src 'self' blob:; "
            "object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
        )
        if request.url.scheme == "https":
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        log.info(
            "http request method=%s path=%s status=%s duration_ms=%s request_id=%s",
            request.method, request.url.path, response.status_code, elapsed_ms, request_id,
        )
        return response

    for r in (auth, alerts, dashboard, inventory, requests, missions, tracking, coldchain, hospitals, aircraft, ai, reports, admin, demo, garage, evidence, mobile_pairing):
        app.include_router(r.router)

    @app.get("/api/health", tags=["system"])
    def health():
        return {
            "status": "ok", "app": "penrose-bloodlinkmw", "version": APP_VERSION, "demo_mode": DEMO_MODE,
            "db_target": DB_TARGET, "flight_ops_enabled": FLIGHT_OPS_ENABLED,
            "real_blood_transport_enabled": REAL_BLOOD_TRANSPORT_ENABLED, "ai_advisory_only": True,
            "data_label": "DEMO DATA",
        }

    @app.get("/api/ready", tags=["system"])
    def readiness():
        try:
            with engine.connect() as connection:
                connection.execute(text("SELECT 1"))
        except Exception as exc:
            log.exception("Database readiness check failed")
            raise HTTPException(status_code=503, detail={"status": "not_ready", "database": "unavailable"}) from exc
        return {"status": "ready", "database": "available", "demo_mode": DEMO_MODE}

    # Serve the built frontend (single origin) when frontend/dist exists.
    if FRONTEND_DIST.exists():
        assets = FRONTEND_DIST / "assets"
        if assets.exists():
            app.mount("/assets", GZipMiddleware(FingerprintedAssets(directory=str(assets)), minimum_size=1024, compresslevel=4), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        def spa(full_path: str):
            if full_path == "api" or full_path.startswith("api/"):
                raise HTTPException(status_code=404, detail="API route not found.")
            base = FRONTEND_DIST.resolve()
            candidate = (base / full_path).resolve()
            if full_path and candidate.is_file() and candidate.is_relative_to(base):
                return FileResponse(str(candidate))
            return FileResponse(str(base / "index.html"), headers={"Cache-Control": "no-cache"})

    return app


app = create_app()
