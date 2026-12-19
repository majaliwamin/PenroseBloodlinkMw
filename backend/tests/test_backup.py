import os
import sqlite3
import sys
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from scripts.backup import create_backup, prune_backups


def test_sqlite_backup_is_consistent_and_private(tmp_path):
    source = tmp_path / "source.db"
    with sqlite3.connect(source) as db:
        db.execute("CREATE TABLE sample (value TEXT)")
        db.execute("INSERT INTO sample VALUES ('snapshot')")

    backup = create_backup(f"sqlite:///{source}", tmp_path / "backups")
    assert backup.is_file() and backup.stat().st_size > 0
    with sqlite3.connect(backup) as db:
        assert db.execute("SELECT value FROM sample").fetchone() == ("snapshot",)
    if os.name == "posix":
        assert backup.stat().st_mode & 0o777 == 0o600


def test_backup_retention_only_removes_old_backup_files(tmp_path):
    old_backup = tmp_path / "bloodlinkmw-20200101T000000000000Z.sqlite3"
    unrelated = tmp_path / "notes.txt"
    old_backup.write_bytes(b"old")
    unrelated.write_text("keep")
    old_timestamp = time.time() - 3 * 86400
    os.utime(old_backup, (old_timestamp, old_timestamp))

    removed = prune_backups(tmp_path, 2)
    assert removed == [old_backup]
    assert not old_backup.exists() and unrelated.exists()


def test_backup_retention_rejects_nonpositive_window(tmp_path):
    with pytest.raises(ValueError, match="at least 1"):
        prune_backups(tmp_path, 0)
