"""Runtime configuration for the Penrose BloodlinkMw backend.

Environment variables:
  DATABASE_URL       SQLAlchemy URL. Default: SQLite file next to this folder.
                     PostgreSQL example: postgresql+psycopg://user:pass@host:5432/bloodlinkmw
  BLOODLINK_SECRET   HMAC secret for demo tokens. Change it in any shared environment.
  CORS_ORIGINS       Comma separated list of allowed browser origins (Vite dev server).
"""
import os
import tempfile
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
MIGRATIONS_DIR = BASE_DIR / "migrations"
FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"

AUTH_MODE = os.environ.get("AUTH_MODE", "local").strip().lower()
# Public visitors must never see a previously populated or production database.
# Keep a fresh, isolated, synthetic dataset for each public-demo process.
_PUBLIC_DEMO_DIR = tempfile.TemporaryDirectory(prefix="bloodlink-isolated-demo-") if AUTH_MODE in {"public_demo", "development"} else None
DATABASE_URL = (
    f"sqlite:///{(Path(_PUBLIC_DEMO_DIR.name) / 'demo.db').as_posix()}"
    if _PUBLIC_DEMO_DIR else
    os.environ.get("DATABASE_URL", f"sqlite:///{(BASE_DIR / 'bloodlinkmw.db').as_posix()}")
)
SECRET_KEY = os.environ.get("BLOODLINK_SECRET", "bloodlinkmw-demo-secret-change-in-production")
TOKEN_TTL_SECONDS = int(os.environ.get("BLOODLINK_TOKEN_TTL", str(12 * 3600)))
PBKDF2_ITERATIONS = int(os.environ.get("BLOODLINK_PBKDF2_ITERATIONS", "600000"))
LOGIN_RATE_LIMIT_ATTEMPTS = int(os.environ.get("BLOODLINK_LOGIN_RATE_LIMIT_ATTEMPTS", "5"))
LOGIN_RATE_LIMIT_WINDOW_SECONDS = int(os.environ.get("BLOODLINK_LOGIN_RATE_LIMIT_WINDOW_SECONDS", "900"))
CORS_ORIGINS = [o.strip() for o in os.environ.get(
    "CORS_ORIGINS", "http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173"
).split(",") if o.strip()]
OIDC_ISSUER_URL = os.environ.get("OIDC_ISSUER_URL", "").strip().rstrip("/")
OIDC_CLIENT_ID = os.environ.get("OIDC_CLIENT_ID", "").strip()
OIDC_CLIENT_SECRET = os.environ.get("OIDC_CLIENT_SECRET", "")
OIDC_REDIRECT_URI = os.environ.get("OIDC_REDIRECT_URI", "").strip()
OIDC_CONFIGURED = all((OIDC_ISSUER_URL, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_REDIRECT_URI))
OIDC_COOKIE_SECURE = os.environ.get("OIDC_COOKIE_SECURE", "true").strip().lower() in {"1", "true", "yes"}

APP_NAME = "Penrose BloodlinkMw API"
APP_VERSION = "1.0.0"

# ---- Safety gates. These are code constants on purpose: no API or UI can enable them. ----
DEMO_MODE = True
FLIGHT_OPS_ENABLED = False           # Real flight commands and real launches stay disabled.
REAL_BLOOD_TRANSPORT_ENABLED = False  # Real blood transport stays disabled.

DEMO_PASSWORD = "demo1234"
DB_TARGET = "PostgreSQL (production / staging)" if DATABASE_URL.startswith("postgresql") else "SQLite (local demo)"
