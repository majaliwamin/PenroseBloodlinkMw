import os
import pathlib
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

# Default to a throwaway SQLite file. Set DATABASE_URL before pytest to test PostgreSQL, e.g.
# DATABASE_URL=postgresql+psycopg://bloodlinkmw:bloodlinkmw@127.0.0.1:5432/bloodlinkmw_test
if not os.environ.get("DATABASE_URL"):
    _tmp = pathlib.Path(tempfile.mkdtemp(prefix="blmw_test_")) / "test.db"
    os.environ["DATABASE_URL"] = f"sqlite:///{_tmp.as_posix()}"
os.environ["BLOODLINK_SECRET"] = "test-secret-for-testing-only-32-chars"
os.environ["CORS_ORIGINS"] = "http://testserver"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.database import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.migrate import run_migrations  # noqa: E402
from app.seed import seed_demo  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(autouse=True)
def fresh_db():
    # Ensure the schema exists even when a test does not start the app lifespan
    # through the session client (for example backup or static-file tests).
    run_migrations(engine)
    with SessionLocal() as db:
        seed_demo(db)
    yield


def auth(client, username: str, password: str = "demo1234") -> dict:
    r = client.post("/api/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}
