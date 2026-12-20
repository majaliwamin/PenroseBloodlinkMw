from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .config import settings
from .database import Base, engine, SessionLocal
from .seed import seed
from .routers import auth, dashboard, inventory, requests, missions, tracking, cold_chain, hospitals, aircraft, alerts, ai, reports, admin

app = FastAPI(title=settings.app_name, version=settings.app_version)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
def on_startup():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed(db)
    finally:
        db.close()

@app.get("/api/health")
def health():
    return {"status": "ok", "app": settings.app_name, "version": settings.app_version, "demo_mode": settings.demo_mode}

app.include_router(auth.router)
app.include_router(dashboard.router)
app.include_router(inventory.router)
app.include_router(requests.router)
app.include_router(missions.router)
app.include_router(tracking.router)
app.include_router(cold_chain.router)
app.include_router(hospitals.router)
app.include_router(aircraft.router)
app.include_router(alerts.router)
app.include_router(ai.router)
app.include_router(reports.router)
app.include_router(admin.router)
