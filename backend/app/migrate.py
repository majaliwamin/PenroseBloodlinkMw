"""Versioned SQL migration runner.

Each file in backend/migrations (NNN_name.sql) runs once, in name order, and is recorded in the
schema_migrations table. Files must be portable between SQLite and PostgreSQL.
"""
import re
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.engine import Engine

from .config import MIGRATIONS_DIR
from .utils import now_iso

_DOLLAR_TAG = re.compile(r"\$([A-Za-z_][A-Za-z0-9_]*)?\$")


def split_statements(sql: str) -> list[str]:
    """Split SQL into statements without cutting inside quotes or comments."""
    statements: list[str] = []
    buf: list[str] = []
    i = 0
    n = len(sql)
    quote: str | None = None
    dollar: str | None = None
    while i < n:
        ch = sql[i]
        nxt = sql[i + 1] if i + 1 < n else ""
        if quote is not None:
            buf.append(ch)
            if ch == quote:
                if nxt == quote:
                    buf.append(nxt)
                    i += 2
                    continue
                quote = None
            i += 1
            continue
        if dollar is not None:
            tag = f"${dollar}$"
            if sql.startswith(tag, i):
                buf.append(tag)
                i += len(tag)
                dollar = None
                continue
            buf.append(ch)
            i += 1
            continue
        if ch == "-" and nxt == "-":
            end = sql.find("\n", i)
            i = n if end == -1 else end + 1
            buf.append("\n")
            continue
        if ch == "/" and nxt == "*":
            end = sql.find("*/", i + 2)
            i = n if end == -1 else end + 2
            buf.append(" ")
            continue
        if ch in ("'", '"'):
            quote = ch
            buf.append(ch)
            i += 1
            continue
        if ch == "$":
            match = _DOLLAR_TAG.match(sql, i)
            if match:
                dollar = match.group(1) or ""
                buf.append(match.group(0))
                i = match.end()
                continue
        if ch == ";":
            statement = "".join(buf).strip()
            if statement:
                statements.append(statement)
            buf = []
            i += 1
            continue
        buf.append(ch)
        i += 1
    statement = "".join(buf).strip()
    if statement:
        statements.append(statement)
    return statements


def run_migrations(engine: Engine, migrations_dir: Path | None = None) -> list[str]:
    folder = migrations_dir or MIGRATIONS_DIR
    applied_now: list[str] = []
    with engine.begin() as conn:
        if conn.dialect.name == "postgresql":
            conn.exec_driver_sql(
                "SELECT pg_advisory_xact_lock(hashtext('penrose_bloodlinkmw_migrations'))"
            )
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
