from app.config import MIGRATIONS_DIR
from app.database import engine
from app.migrate import split_statements


def test_branding_migration_preserves_custom_records_and_revision_snapshot(client):
    # A transaction is rolled back to leave the seeded test database unchanged.
    # This test runs on both SQLite and PostgreSQL in CI.
    migration = MIGRATIONS_DIR / "008_correct_aircraft_branding.sql"
    with engine.connect() as conn:
        assert conn.exec_driver_sql("SELECT model FROM aircraft WHERE id='PB001'").scalar_one() == "Penrose BloodlinkMw (demo carrier)"
        conn.exec_driver_sql("UPDATE aircraft SET model='MediLift X2 (demo carrier)' WHERE id='PB001'")
        conn.exec_driver_sql("UPDATE aircraft SET model='Custom aircraft', name='Drone #PB002' WHERE id='PB002'")
        conn.exec_driver_sql(
            "INSERT INTO garage_revisions (project,revision,aircraft,author,saved,title,snapshot) "
            "VALUES ('branding-test',1,'PB001','test','2026-01-01','Penrose Medlift X2 study','{}'),"
            "('branding-test',2,'PB001','test','2026-01-02','My custom project','{}')"
        )
        for statement in split_statements(migration.read_text(encoding="utf-8")):
            conn.exec_driver_sql(statement)
        assert conn.exec_driver_sql("SELECT model FROM aircraft WHERE id='PB001'").scalar_one() == "Penrose BloodlinkMw (demo carrier)"
        assert conn.exec_driver_sql("SELECT model FROM aircraft WHERE id='PB002'").scalar_one() == "Custom aircraft"
        rows = conn.exec_driver_sql("SELECT revision,title,snapshot FROM garage_revisions WHERE project='branding-test' ORDER BY revision").all()
        assert [tuple(row) for row in rows] == [(1, "Penrose BloodlinkMw study", "{}"), (2, "My custom project", "{}")]
        conn.rollback()
