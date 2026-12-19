"""Penrose BloodlinkMw — FastAPI application entry point.

Run locally:
    .venv/Scripts/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import (
    APP_NAME, APP_VERSION, CORS_ORIGINS, DB_TARGET, DEMO_MODE, FLIGHT_OPS_ENABLED, FRONTEND_DIST,
    REAL_BLOOD_TRANSPORT_ENABLED,
)
from .database import SessionLocal, engine
from .migrate import run_migrations
from .routers import (
    admin, ai, aircraft, alerts, auth, coldchain, dashboard, demo, hospitals, inventory, missions, reports,
    requests, tracking,
)
from .seed import ensure_seed, reanchor_demo

log = logging.getLogger("bloodlinkmw")


@asynccontextmanager
async def lifespan(_app: FastAPI):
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

    for r in (auth, alerts, dashboard, inventory, requests, missions, tracking, coldchain, hospitals, aircraft, ai, reports, admin, demo):
        app.include_router(r.router)

    @app.get("/api/health", tags=["system"])
    def health():
        return {
            "status": "ok", "app": "penrose-bloodlinkmw", "version": APP_VERSION, "demo_mode": DEMO_MODE,
            "db_target": DB_TARGET, "flight_ops_enabled": FLIGHT_OPS_ENABLED,
            "real_blood_transport_enabled": REAL_BLOOD_TRANSPORT_ENABLED, "ai_advisory_only": True,
            "data_label": "DEMO DATA",
        }

    # Serve the built frontend (single origin) when frontend/dist exists.
    if FRONTEND_DIST.exists():
        assets = FRONTEND_DIST / "assets"
        if assets.exists():
            app.mount("/assets", StaticFiles(directory=str(assets)), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        def spa(full_path: str):
            if full_path.startswith("api"):
                raise HTTPException(status_code=404, detail="API route not found.")
            candidate = (FRONTEND_DIST / full_path).resolve()
            if full_path and candidate.is_file() and str(candidate).startswith(str(FRONTEND_DIST.resolve())):
                return FileResponse(str(candidate))
            return FileResponse(str(FRONTEND_DIST / "index.html"))

    return app


app = create_app()
