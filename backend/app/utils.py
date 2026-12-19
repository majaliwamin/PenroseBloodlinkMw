"""Small shared helpers: portable IDs, UTC time strings, and booleans stored as 0/1.

Timestamps are ISO-8601 UTC strings (for example 2026-12-01T10:24:00Z). ISO strings sort
correctly, so they work the same on SQLite and PostgreSQL.
"""
import uuid
from datetime import datetime, timedelta, timezone


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime | None = None) -> str:
    dt = dt or utcnow()
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)
    except ValueError:
        return None


def now_iso() -> str:
    return iso(utcnow())


def ago(**delta) -> str:
    """Timestamp a given time before now, for example ago(minutes=12)."""
    return iso(utcnow() - timedelta(**delta))


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def b2i(v: bool) -> int:
    return 1 if v else 0


def i2b(v) -> bool:
    return bool(v)
