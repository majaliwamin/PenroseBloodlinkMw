#!/usr/bin/env python3
"""Create a consistent local SQLite or PostgreSQL backup."""

import os
import re
import shutil
import sqlite3
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import unquote


def sqlite_source(database_url: str) -> Path:
    if not database_url.startswith("sqlite:///") or database_url.endswith(":memory:"):
        raise ValueError("DATABASE_URL must reference a file-backed SQLite database.")
    raw_path = unquote(database_url[len("sqlite:///"):].split("?", 1)[0])
    if not raw_path:
        raise ValueError("DATABASE_URL does not contain a SQLite file path.")
    return Path(raw_path).expanduser().resolve()


def create_backup(database_url: str, directory: Path) -> Path:
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    if database_url.startswith("sqlite:///"):
        source = sqlite_source(database_url)
        if not source.is_file():
            raise FileNotFoundError(f"SQLite database does not exist: {source}")
        final = directory / f"bloodlinkmw-{timestamp}.sqlite3"
        temporary = final.with_suffix(".sqlite3.tmp")
        src = dst = None
        try:
            fd = os.open(temporary, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            os.close(fd)
            src = sqlite3.connect(f"file:{source}?mode=ro", uri=True)
            dst = sqlite3.connect(temporary)
            src.backup(dst)
            # Close both connections before replacing the file. On Windows an open
            # handle makes the rename fail with PermissionError.
            dst.close()
            dst = None
            src.close()
            src = None
            if temporary.stat().st_size == 0:
                raise RuntimeError("SQLite backup is empty.")
            temporary.replace(final)
        except Exception:
            if dst is not None:
                dst.close()
            if src is not None:
                src.close()
            temporary.unlink(missing_ok=True)
            raise
        return final

    if database_url.startswith(("postgresql://", "postgres://", "postgresql+")):
        service = os.environ.get("PGSERVICE", "")
        if not re.fullmatch(r"[A-Za-z0-9_.-]+", service):
            raise ValueError("Set PGSERVICE to a libpq service name; keep credentials in a protected pg_service.conf/pgpass.")
        if not shutil.which("pg_dump"):
            raise RuntimeError("pg_dump is required for PostgreSQL backups.")
        final = directory / f"bloodlinkmw-{timestamp}.dump"
        temporary = final.with_suffix(".dump.tmp")
        try:
            fd = os.open(temporary, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            os.close(fd)
            subprocess.run(
                ["pg_dump", "--format=custom", f"--file={temporary}", f"--dbname=service={service}"],
                check=True,
            )
            if temporary.stat().st_size == 0:
                raise RuntimeError("PostgreSQL backup is empty.")
            temporary.replace(final)
        except Exception:
            temporary.unlink(missing_ok=True)
            raise
        return final

    raise ValueError("DATABASE_URL must use SQLite or PostgreSQL.")


def prune_backups(directory: Path, retention_days: int, now: datetime | None = None) -> list[Path]:
    if retention_days < 1:
        raise ValueError("BACKUP_RETENTION_DAYS must be at least 1.")
    cutoff = (now or datetime.now(timezone.utc)).timestamp() - timedelta(days=retention_days).total_seconds()
    removed = []
    for path in directory.iterdir():
        if path.is_file() and re.fullmatch(r"bloodlinkmw-\d{8}T\d{12}Z\.(sqlite3|dump)", path.name):
            if path.stat().st_mtime < cutoff:
                path.unlink()
                removed.append(path)
    return removed


def main() -> int:
    database_url = os.environ.get("DATABASE_URL", "")
    if not database_url:
        raise ValueError("DATABASE_URL must be set.")
    directory = Path(os.environ.get("BACKUP_DIRECTORY", "./backups")).expanduser().resolve()
    backup = create_backup(database_url, directory)
    print(f"Backup created: {backup}")
    retention = os.environ.get("BACKUP_RETENTION_DAYS")
    if retention:
        removed = prune_backups(directory, int(retention))
        print(f"Removed {len(removed)} backup(s) older than {retention} day(s).")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print(f"Backup failed: {exc}", file=sys.stderr)
        sys.exit(1)
