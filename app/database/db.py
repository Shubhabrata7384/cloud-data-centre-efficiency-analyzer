"""SQLite database initialization and connection helpers."""

from contextlib import contextmanager
from pathlib import Path
import sqlite3
from typing import Iterator

CREATE_CONFIGURATIONS_TABLE_SQL = """
CREATE TABLE IF NOT EXISTS configurations (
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


def init_db(db_path: Path) -> None:
    """Create the SQLite database file and schema if they do not already exist."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(db_path) as conn:
        conn.execute(CREATE_CONFIGURATIONS_TABLE_SQL)
        conn.commit()


@contextmanager
def get_connection(db_path: Path) -> Iterator[sqlite3.Connection]:
    """Yield a SQLite connection configured with row dict-like access."""
    init_db(db_path)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def check_db_health(db_path: Path) -> bool:
    """Verify the SQLite database is readable and writable."""
    try:
        with get_connection(db_path) as conn:
            conn.execute("SELECT 1").fetchone()
        return True
    except sqlite3.Error:
        return False
