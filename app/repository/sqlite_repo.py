"""SQLite implementation of ConfigurationRepository with WAL mode and versioned migrations."""

import logging
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

from app.core.numeric import to_decimal
from app.core.units import validate_unit
from app.repository.backup import backup_database
from app.repository.base import (
    ConfigurationCreate,
    ConfigurationPage,
    ConfigurationRecord,
)
from app.repository.errors import RepositoryIntegrityError, RepositoryUnavailable

logger = logging.getLogger(__name__)

MIGRATIONS_DIR = Path(__file__).resolve().parent / "migrations"
TARGET_SCHEMA_VERSION = 2
LEGACY_REQUIRED_COLUMNS = frozenset(
    {
        "id",
        "configuration_name",
        "unit",
        "servers_power",
        "storage_power",
        "networking_power",
        "it_equipment_power",
        "cooling_power",
        "total_facility_power",
        "other_facility_power",
        "pue",
        "dcie",
        "it_share_percent",
        "cooling_share_percent",
        "other_share_percent",
        "efficiency_tier",
        "efficiency_status",
        "created_at",
    }
)


def _decimal_to_text(value: Decimal) -> str:
    """Serialize Decimal as fixed-point text without scientific notation."""
    return format(value, "f")


def _optional_decimal_to_text(value: Decimal | None) -> str | None:
    return None if value is None else _decimal_to_text(value)


def _row_to_decimal(raw: object, field_name: str) -> Decimal:
    return to_decimal(raw, field_name, field=field_name)


def _optional_row_to_decimal(raw: object, field_name: str) -> Decimal | None:
    if raw is None:
        return None
    return _row_to_decimal(raw, field_name)


def _row_to_record(row: sqlite3.Row) -> ConfigurationRecord:
    """Convert a SQLite row into a Decimal-backed ConfigurationRecord."""
    return ConfigurationRecord(
        id=int(row["id"]),
        configuration_name=str(row["configuration_name"]),
        unit=validate_unit(str(row["unit"])),
        servers_power=_optional_row_to_decimal(row["servers_power"], "servers_power"),
        storage_power=_optional_row_to_decimal(row["storage_power"], "storage_power"),
        networking_power=_optional_row_to_decimal(row["networking_power"], "networking_power"),
        it_equipment_power=_row_to_decimal(row["it_equipment_power"], "it_equipment_power"),
        cooling_power=_row_to_decimal(row["cooling_power"], "cooling_power"),
        other_facility_power=_row_to_decimal(row["other_facility_power"], "other_facility_power"),
        total_facility_power=_row_to_decimal(row["total_facility_power"], "total_facility_power"),
        pue=_row_to_decimal(row["pue"], "pue"),
        dcie=_row_to_decimal(row["dcie"], "dcie"),
        it_share_percent=_row_to_decimal(row["it_share_percent"], "it_share_percent"),
        cooling_share_percent=_row_to_decimal(
            row["cooling_share_percent"],
            "cooling_share_percent",
        ),
        other_share_percent=_row_to_decimal(row["other_share_percent"], "other_share_percent"),
        efficiency_tier=str(row["efficiency_tier"]),
        efficiency_status=str(row["efficiency_status"]),
        created_at=str(row["created_at"]),
    )


class SqliteConfigurationRepository:
    """Thread-safe, connection-per-operation SQLite configuration repository."""

    def __init__(self, db_path: Path, *, busy_timeout_ms: int = 5000) -> None:
        self.db_path = db_path
        self.busy_timeout_ms = busy_timeout_ms

    def _apply_connection_pragmas(self, conn: sqlite3.Connection) -> None:
        conn.execute(f"PRAGMA busy_timeout={self.busy_timeout_ms};")
        conn.execute("PRAGMA foreign_keys=ON;")
        conn.execute("PRAGMA synchronous=NORMAL;")

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        """Open a single SQLite connection with explicit commit/rollback and closure."""
        conn: sqlite3.Connection | None = None
        try:
            conn = sqlite3.connect(
                self.db_path,
                timeout=self.busy_timeout_ms / 1000.0,
            )
            conn.row_factory = sqlite3.Row
            self._apply_connection_pragmas(conn)
            yield conn
            conn.commit()
        except sqlite3.IntegrityError as exc:
            if conn is not None:
                conn.rollback()
            raise RepositoryIntegrityError(f"Database integrity constraint failed: {exc}") from exc
        except (sqlite3.Error, OSError) as exc:
            if conn is not None:
                try:
                    conn.rollback()
                except sqlite3.Error:
                    pass
            raise RepositoryUnavailable(f"SQLite persistence error: {exc}") from exc
        finally:
            if conn is not None:
                conn.close()

    def _apply_migration_script(
        self,
        conn: sqlite3.Connection,
        sql_path: Path,
        target_version: int,
    ) -> None:
        sql_body = sql_path.read_text(encoding="utf-8")
        try:
            conn.executescript(
                f"BEGIN IMMEDIATE;\n{sql_body}\nPRAGMA user_version = {target_version};\nCOMMIT;"
            )
        except sqlite3.Error:
            try:
                conn.rollback()
            except sqlite3.Error:
                pass
            raise

    def initialize(self) -> None:
        """Initialize the SQLite database once, enabling WAL mode and applying migrations."""
        try:
            self.db_path.parent.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            raise RepositoryUnavailable(
                f"Cannot create database directory {self.db_path.parent}: {exc}"
            ) from exc

        conn: sqlite3.Connection | None = None
        try:
            conn = sqlite3.connect(
                self.db_path,
                timeout=self.busy_timeout_ms / 1000.0,
            )
            conn.row_factory = sqlite3.Row
            self._apply_connection_pragmas(conn)

            current_mode_row = conn.execute("PRAGMA journal_mode;").fetchone()
            current_mode = str(current_mode_row[0]).lower() if current_mode_row else ""
            if current_mode != "wal":
                conn.execute("PRAGMA journal_mode=WAL;")

            version_row = conn.execute("PRAGMA user_version;").fetchone()
            current_version = int(version_row[0]) if version_row else 0

            table_exists = (
                conn.execute(
                    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'configurations';"
                ).fetchone()
                is not None
            )

            if current_version == 0 and table_exists:
                columns = {
                    str(row["name"])
                    for row in conn.execute("PRAGMA table_info(configurations);").fetchall()
                }
                missing = LEGACY_REQUIRED_COLUMNS - columns
                if missing:
                    raise RepositoryUnavailable(
                        f"Existing database table is missing expected columns: {sorted(missing)}"
                    )
                conn.close()
                conn = None

                stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
                backup_path = (
                    self.db_path.parent
                    / f"{self.db_path.stem}.pre_v{TARGET_SCHEMA_VERSION}_{stamp}.bak.db"
                )
                backup_database(self.db_path, backup_path)
                logger.info(
                    "Created pre-migration SQLite backup at %s before upgrading unversioned schema.",
                    backup_path,
                )

                conn = sqlite3.connect(
                    self.db_path,
                    timeout=self.busy_timeout_ms / 1000.0,
                )
                conn.row_factory = sqlite3.Row
                self._apply_connection_pragmas(conn)
                conn.execute("PRAGMA user_version = 1;")
                conn.commit()
                current_version = 1
            elif current_version < TARGET_SCHEMA_VERSION and table_exists:
                row_count = int(conn.execute("SELECT COUNT(*) FROM configurations;").fetchone()[0])
                if row_count > 0:
                    conn.close()
                    conn = None
                    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
                    backup_path = (
                        self.db_path.parent
                        / f"{self.db_path.stem}.pre_v{TARGET_SCHEMA_VERSION}_{stamp}.bak.db"
                    )
                    backup_database(self.db_path, backup_path)
                    conn = sqlite3.connect(
                        self.db_path,
                        timeout=self.busy_timeout_ms / 1000.0,
                    )
                    conn.row_factory = sqlite3.Row
                    self._apply_connection_pragmas(conn)

            if current_version < 1:
                self._apply_migration_script(conn, MIGRATIONS_DIR / "001_initial.sql", 1)
                current_version = 1
                logger.info("Applied SQLite migration 001_initial.sql.")

            if current_version < 2:
                self._apply_migration_script(conn, MIGRATIONS_DIR / "002_constraints.sql", 2)
                logger.info("Applied SQLite migration 002_constraints.sql.")
        except (sqlite3.Error, OSError) as exc:
            raise RepositoryUnavailable(f"Failed initializing SQLite database: {exc}") from exc
        finally:
            if conn is not None:
                conn.close()

    def add(self, config: ConfigurationCreate) -> ConfigurationRecord:
        """Persist a new configuration and return the stored record."""
        created_at = datetime.now(UTC).isoformat(timespec="seconds")
        result = config.result

        with self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO configurations (
                    configuration_name,
                    unit,
                    servers_power,
                    storage_power,
                    networking_power,
                    it_equipment_power,
                    cooling_power,
                    total_facility_power,
                    other_facility_power,
                    pue,
                    dcie,
                    it_share_percent,
                    cooling_share_percent,
                    other_share_percent,
                    efficiency_tier,
                    efficiency_status,
                    created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    config.configuration_name,
                    result.unit,
                    _optional_decimal_to_text(result.servers_power),
                    _optional_decimal_to_text(result.storage_power),
                    _optional_decimal_to_text(result.networking_power),
                    _decimal_to_text(result.it_equipment_power),
                    _decimal_to_text(result.cooling_power),
                    _decimal_to_text(result.total_facility_power),
                    _decimal_to_text(result.other_facility_power),
                    _decimal_to_text(result.pue),
                    _decimal_to_text(result.dcie),
                    _decimal_to_text(result.it_share_percent),
                    _decimal_to_text(result.cooling_share_percent),
                    _decimal_to_text(result.other_share_percent),
                    result.efficiency_tier,
                    result.efficiency_status,
                    created_at,
                ),
            )
            new_id = cursor.lastrowid
            row = conn.execute(
                "SELECT * FROM configurations WHERE id = ?;",
                (new_id,),
            ).fetchone()

        if row is None:
            raise RepositoryUnavailable("Inserted configuration could not be retrieved.")
        return _row_to_record(row)

    def list(self, limit: int = 50, offset: int = 0) -> ConfigurationPage:
        """List saved configurations newest-first with total count."""
        with self._connect() as conn:
            total_row = conn.execute("SELECT COUNT(*) FROM configurations;").fetchone()
            total = int(total_row[0]) if total_row is not None else 0
            rows = conn.execute(
                "SELECT * FROM configurations ORDER BY id DESC LIMIT ? OFFSET ?;",
                (limit, offset),
            ).fetchall()

        return ConfigurationPage(
            items=[_row_to_record(row) for row in rows],
            total=total,
            limit=limit,
            offset=offset,
        )

    def get(self, config_id: int) -> ConfigurationRecord | None:
        """Fetch a single saved configuration by ID, or None if missing."""
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM configurations WHERE id = ?;",
                (config_id,),
            ).fetchone()
        return _row_to_record(row) if row is not None else None

    def delete(self, config_id: int) -> bool:
        """Delete a saved configuration by ID. Return True if a row was removed."""
        with self._connect() as conn:
            cursor = conn.execute(
                "DELETE FROM configurations WHERE id = ?;",
                (config_id,),
            )
            return cursor.rowcount > 0

    def ping(self) -> bool:
        """Verify SQLite readability and writability via a zero-mutation write probe."""
        if not self.db_path.exists():
            raise RepositoryUnavailable(f"Database file does not exist: {self.db_path}")

        with self._connect() as conn:
            conn.execute("SELECT 1;").fetchone()
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute("DELETE FROM configurations WHERE id = -1;")
            conn.execute("ROLLBACK;")
        return True
