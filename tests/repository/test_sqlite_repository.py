"""Repository tests covering SQLite migrations, constraints, concurrency, and backups."""

import os
import sqlite3
import sys
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from decimal import Decimal
from pathlib import Path

import pytest
from app.core.calculations import CalculationInput, calculate_power_metrics
from app.repository.backup import backup_database, restore_database
from app.repository.base import ConfigurationCreate
from app.repository.errors import RepositoryIntegrityError, RepositoryUnavailable
from app.repository.sqlite_repo import SqliteConfigurationRepository


def _sample_result(it_val: str = "500", cool_val: str = "200", total_val: str = "800"):
    return calculate_power_metrics(
        CalculationInput(
            it_equipment_power=Decimal(it_val),
            cooling_power=Decimal(cool_val),
            total_facility_power=Decimal(total_val),
            unit="kW",
        )
    )


def test_sqlite_migrations_fresh_db_pragmas_constraints_and_pagination(tmp_path: Path) -> None:
    db_file = tmp_path / "fresh.db"
    repo = SqliteConfigurationRepository(db_file)
    repo.initialize()

    with closing(sqlite3.connect(db_file)) as conn:
        assert conn.execute("PRAGMA user_version;").fetchone()[0] == 2
        assert str(conn.execute("PRAGMA journal_mode;").fetchone()[0]).lower() == "wal"
        indexes = {row[1] for row in conn.execute("PRAGMA index_list(configurations);").fetchall()}
        assert "idx_configurations_created_at" in indexes

    # Insert 5 records and verify pagination + Decimal round-trip
    for i in range(1, 6):
        repo.add(ConfigurationCreate(f"Site {i}", _sample_result("500", "200", str(750 + i * 10))))

    page1 = repo.list(limit=2, offset=0)
    assert page1.total == 5
    assert page1.limit == 2
    assert page1.offset == 0
    assert [item.configuration_name for item in page1.items] == ["Site 5", "Site 4"]
    assert isinstance(page1.items[0].pue, Decimal)

    page2 = repo.list(limit=2, offset=2)
    assert [item.configuration_name for item in page2.items] == ["Site 3", "Site 2"]

    fetched = repo.get(page1.items[0].id)
    assert fetched is not None
    assert fetched.configuration_name == "Site 5"
    assert repo.get(99999) is None

    # Verify CHECK constraints block invalid direct SQL inserts
    with pytest.raises(RepositoryIntegrityError):
        with repo._connect() as conn:
            conn.execute(
                """
                INSERT INTO configurations (
                    configuration_name, unit, it_equipment_power, cooling_power,
                    total_facility_power, other_facility_power, pue, dcie,
                    it_share_percent, cooling_share_percent, other_share_percent,
                    efficiency_tier, efficiency_status, created_at
                ) VALUES ('Bad', 'BTU', '100', '0', '100', '0', '1.0', '100', '100', '0', '0', 'ideal', 'Ideal', '2026-01-01T00:00:00Z')
                """
            )


def test_legacy_unversioned_db_migration_preserves_existing_data_and_creates_backup(
    tmp_path: Path,
) -> None:
    db_file = tmp_path / "legacy.db"
    # Create legacy unversioned 18-column REAL schema (user_version == 0) with 2 rows
    conn = sqlite3.connect(db_file)
    conn.execute(
        """
        CREATE TABLE configurations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            configuration_name TEXT NOT NULL,
            unit TEXT NOT NULL DEFAULT 'kW',
            servers_power REAL,
            storage_power REAL,
            networking_power REAL,
            it_equipment_power REAL NOT NULL,
            cooling_power REAL NOT NULL,
            total_facility_power REAL NOT NULL,
            other_facility_power REAL NOT NULL,
            pue REAL NOT NULL,
            dcie REAL NOT NULL,
            it_share_percent REAL NOT NULL,
            cooling_share_percent REAL NOT NULL,
            other_share_percent REAL NOT NULL,
            efficiency_tier TEXT NOT NULL,
            efficiency_status TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        """
    )
    conn.execute(
        """
        INSERT INTO configurations (
            configuration_name, unit, servers_power, storage_power, networking_power,
            it_equipment_power, cooling_power, total_facility_power, other_facility_power,
            pue, dcie, it_share_percent, cooling_share_percent, other_share_percent,
            efficiency_tier, efficiency_status, created_at
        ) VALUES ('Legacy Site', 'kW', 350.0, 100.0, 50.0, 500.0, 200.0, 800.0, 100.0, 1.6, 62.5, 62.5, 25.0, 12.5, 'moderate', 'Moderate', '2026-11-24T12:00:00+00:00')
        """
    )
    conn.execute(
        """
        INSERT INTO configurations (
            configuration_name, unit, servers_power, storage_power, networking_power,
            it_equipment_power, cooling_power, total_facility_power, other_facility_power,
            pue, dcie, it_share_percent, cooling_share_percent, other_share_percent,
            efficiency_tier, efficiency_status, created_at
        ) VALUES ('Legacy Direct', 'MW', NULL, NULL, NULL, 0.1, 0.2, 0.3, 0.0, 3.0, 33.33, 33.33, 66.67, 0.0, 'inefficient', 'Inefficient', '2026-11-24T12:05:00+00:00')
        """
    )
    conn.commit()
    conn.close()

    repo = SqliteConfigurationRepository(db_file)
    repo.initialize()

    # Backup file must have been created before schema rebuild
    backups = list(tmp_path.glob("legacy.pre_v2_*.bak.db"))
    assert len(backups) == 1

    # Both legacy records must survive intact with Decimal conversion
    page = repo.list(limit=50, offset=0)
    assert page.total == 2
    assert page.items[0].configuration_name == "Legacy Direct"
    assert page.items[0].servers_power is None
    assert page.items[0].it_equipment_power == Decimal("0.1")
    assert page.items[1].configuration_name == "Legacy Site"
    assert page.items[1].pue == Decimal("1.6")


def test_backup_and_restore_roundtrip(tmp_path: Path) -> None:
    db_file = tmp_path / "active.db"
    repo = SqliteConfigurationRepository(db_file)
    repo.initialize()
    saved = repo.add(ConfigurationCreate("Pre-Backup", _sample_result()))

    backup_file = backup_database(db_file)
    assert backup_file.exists()

    # Delete record in active DB, then restore from backup
    assert repo.delete(saved.id) is True
    assert repo.list().total == 0

    restore_database(backup_file, db_file)
    restored = repo.list()
    assert restored.total == 1
    assert restored.items[0].configuration_name == "Pre-Backup"


def test_concurrent_sqlite_access_under_wal(tmp_path: Path) -> None:
    db_file = tmp_path / "concurrent.db"
    repo = SqliteConfigurationRepository(db_file)
    repo.initialize()
    res = _sample_result()

    def worker(idx: int) -> int:
        rec = repo.add(ConfigurationCreate(f"Worker-{idx}", res))
        return rec.id

    with ThreadPoolExecutor(max_workers=6) as pool:
        ids = list(pool.map(worker, range(24)))

    assert len(set(ids)) == 24
    assert repo.list(limit=50).total == 24


def test_ping_detects_missing_and_readonly_database(tmp_path: Path) -> None:
    missing = tmp_path / "missing.db"
    repo_missing = SqliteConfigurationRepository(missing)
    with pytest.raises(RepositoryUnavailable):
        repo_missing.ping()

    db_file = tmp_path / "ro.db"
    repo = SqliteConfigurationRepository(db_file)
    repo.initialize()
    assert repo.ping() is True

    os.chmod(db_file, 0o444)
    try:
        with pytest.raises(RepositoryUnavailable):
            repo.ping()
    finally:
        for suffix in ("", "-wal", "-shm"):
            p = Path(f"{db_file}{suffix}")
            if p.exists():
                os.chmod(p, 0o644)


def test_backup_cli_v1_migration_and_error_paths(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.repository.backup import main as backup_cli_main
    from app.repository.backup import verify_sqlite_integrity
    from app.repository.errors import RepositoryError

    # Missing source/backup paths raise RepositoryUnavailable
    with pytest.raises(RepositoryUnavailable):
        backup_database(tmp_path / "nope.db")
    with pytest.raises(RepositoryUnavailable):
        restore_database(tmp_path / "nope.bak.db", tmp_path / "target.db")

    # Corrupted file fails integrity check
    bad_file = tmp_path / "corrupt.db"
    bad_file.write_text("not a sqlite file", encoding="utf-8")
    with pytest.raises((RepositoryError, RepositoryUnavailable)):
        verify_sqlite_integrity(bad_file)

    # Incompatible legacy table schema fails safely during initialize()
    broken_legacy = tmp_path / "broken_legacy.db"
    with closing(sqlite3.connect(broken_legacy)) as conn:
        conn.execute("CREATE TABLE configurations (id INTEGER PRIMARY KEY, name TEXT);")
        conn.commit()
    with pytest.raises(RepositoryUnavailable):
        SqliteConfigurationRepository(broken_legacy).initialize()

    # v1 database with existing rows migrates to v2 with pre-migration backup
    v1_db = tmp_path / "v1_db.db"
    mig1 = Path("app/repository/migrations/001_initial.sql").read_text(encoding="utf-8")
    with closing(sqlite3.connect(v1_db)) as conn:
        conn.executescript(mig1 + "\nPRAGMA user_version = 1;")
        conn.execute(
            """
            INSERT INTO configurations (
                configuration_name, unit, it_equipment_power, cooling_power,
                total_facility_power, other_facility_power, pue, dcie,
                it_share_percent, cooling_share_percent, other_share_percent,
                efficiency_tier, efficiency_status, created_at
            ) VALUES ('V1 Row', 'kW', 500, 200, 800, 100, 1.6, 62.5, 62.5, 25.0, 12.5, 'moderate', 'Moderate', '2026-11-24T00:00:00Z')
            """
        )
        conn.commit()
    v1_repo = SqliteConfigurationRepository(v1_db)
    v1_repo.initialize()
    assert v1_repo.list().total == 1
    assert len(list(tmp_path.glob("v1_db.pre_v2_*.bak.db"))) == 1

    # CLI backup and restore round-trip
    cli_bak = tmp_path / "cli.bak.db"
    monkeypatch.setattr(
        sys, "argv", ["backup", "backup", "--source", str(v1_db), "--dest", str(cli_bak)]
    )
    backup_cli_main()
    assert cli_bak.exists()

    cli_restored = tmp_path / "cli_restored.db"
    monkeypatch.setattr(
        sys, "argv", ["backup", "restore", "--backup", str(cli_bak), "--target", str(cli_restored)]
    )
    backup_cli_main()
    assert SqliteConfigurationRepository(cli_restored).list().total == 1
