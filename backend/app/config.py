from pydantic import BaseModel
import os

class Settings(BaseModel):
    app_name: str = "Penrose BloodlinkMw API"
    app_version: str = "1.0.0"
    demo_mode: bool = os.getenv("BLOODLINK_DEMO_MODE", "true").lower() == "true"
    secret_key: str = os.getenv("SECRET_KEY", "penrose-bloodlinkmw-demo-secret-change-in-production")
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 8
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///./bloodlink_demo.db")
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173"]

settings = Settings()
