"""Versioned SQL migration runner.

Each file in backend/migrations (NNN_name.sql) runs once, in name order, and is recorded in the
schema_migrations table. Files must be portable between SQLite and PostgreSQL.
"""
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.engine import Engine

from .config import MIGRATIONS_DIR
from .utils import now_iso


def split_statements(sql: str) -> list[str]:
    lines = [ln for ln in sql.splitlines() if not ln.strip().startswith("--")]
    body = "\n".join(lines)
    return [s.strip() for s in body.split(";") if s.strip()]


def run_migrations(engine: Engine, migrations_dir: Path | None = None) -> list[str]:
    folder = migrations_dir or MIGRATIONS_DIR
    applied_now: list[str] = []
    with engine.begin() as conn:
        conn.exec_driver_sql(
            "CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)"
        )
        done = {row[0] for row in conn.exec_driver_sql("SELECT version FROM schema_migrations")}
        for path in sorted(folder.glob("*.sql")):
            if path.stem in done:
                continue
            for stmt in split_statements(path.read_text(encoding="utf-8")):
                conn.exec_driver_sql(stmt)
            conn.execute(
                text("INSERT INTO schema_migrations (version, applied_at) VALUES (:v, :a)"),
                {"v": path.stem, "a": now_iso()},
            )
            applied_now.append(path.stem)
    return applied_now
