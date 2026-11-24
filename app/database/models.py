"""CRUD operations for optional SQLite configuration history."""

from datetime import datetime, timezone
from pathlib import Path
import sqlite3
from typing import Optional

from app.core.calculations import CalculationResult
from app.database.db import get_connection


def _row_to_dict(row: sqlite3.Row) -> dict:
    """Convert a SQLite Row into a serializable dictionary."""
    return {
        "id": row["id"],
        "configuration_name": row["configuration_name"],
        "unit": row["unit"],
        "servers_power": row["servers_power"],
        "storage_power": row["storage_power"],
        "networking_power": row["networking_power"],
        "it_equipment_power": row["it_equipment_power"],
        "cooling_power": row["cooling_power"],
        "other_facility_power": row["other_facility_power"],
        "total_facility_power": row["total_facility_power"],
        "pue": row["pue"],
        "dcie": row["dcie"],
        "it_share_percent": row["it_share_percent"],
        "cooling_share_percent": row["cooling_share_percent"],
        "other_share_percent": row["other_share_percent"],
        "efficiency_tier": row["efficiency_tier"],
        "efficiency_status": row["efficiency_status"],
        "created_at": row["created_at"],
    }


def create_configuration(
    db_path: Path,
    configuration_name: str,
    result: CalculationResult,
) -> dict:
    """Persist a validated, server-calculated configuration and return the stored record."""
    created_at = datetime.now(timezone.utc).isoformat(timespec="seconds")

    with get_connection(db_path) as conn:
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
                configuration_name,
                result.unit,
                result.servers_power,
                result.storage_power,
                result.networking_power,
                result.it_equipment_power,
                result.cooling_power,
                result.total_facility_power,
                result.other_facility_power,
                result.pue,
                result.dcie,
                result.it_share_percent,
                result.cooling_share_percent,
                result.other_share_percent,
                result.efficiency_tier,
                result.efficiency_status,
                created_at,
            ),
        )
        new_id = cursor.lastrowid
        row = conn.execute(
            "SELECT * FROM configurations WHERE id = ?",
            (new_id,),
        ).fetchone()

    if row is None:
        raise RuntimeError("Inserted configuration could not be retrieved.")
    return _row_to_dict(row)


def list_configurations(db_path: Path) -> list[dict]:
    """Return all saved configurations ordered from newest to oldest."""
    with get_connection(db_path) as conn:
        rows = conn.execute(
            "SELECT * FROM configurations ORDER BY id DESC"
        ).fetchall()
    return [_row_to_dict(row) for row in rows]


def get_configuration_by_id(db_path: Path, config_id: int) -> Optional[dict]:
    """Fetch a single saved configuration by primary key."""
    with get_connection(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM configurations WHERE id = ?",
            (config_id,),
        ).fetchone()
    return _row_to_dict(row) if row is not None else None


def delete_configuration(db_path: Path, config_id: int) -> bool:
    """Delete a saved configuration by ID. Returns True if a row was removed."""
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            "DELETE FROM configurations WHERE id = ?",
            (config_id,),
        )
        return cursor.rowcount > 0
