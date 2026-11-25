"""Online SQLite backup and restore helpers using sqlite3.Connection.backup()."""

import argparse
import sqlite3
import tempfile
from datetime import UTC, datetime
from pathlib import Path

from app.repository.errors import RepositoryError, RepositoryUnavailable


def verify_sqlite_integrity(db_path: Path) -> None:
    """Run SQLite PRAGMA integrity_check and raise RepositoryError on failure."""
    conn: sqlite3.Connection | None = None
    try:
        conn = sqlite3.connect(db_path)
        result = conn.execute("PRAGMA integrity_check").fetchone()
        if not result or result[0] != "ok":
            raise RepositoryError(f"SQLite integrity check failed for {db_path}: {result}")
    except sqlite3.Error as exc:
        raise RepositoryUnavailable(f"Failed verifying SQLite database {db_path}: {exc}") from exc
    finally:
        if conn is not None:
            conn.close()


def backup_database(source_path: Path, destination_path: Path | None = None) -> Path:
    """Create a hot consistent online backup using SQLite's backup API and verify integrity."""
    if not source_path.exists():
        raise RepositoryUnavailable(f"Source database does not exist: {source_path}")

    if destination_path is None:
        stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
        destination_path = source_path.parent / f"{source_path.stem}.{stamp}.bak.db"

    destination_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = destination_path.with_suffix(".tmp.db")

    src_conn: sqlite3.Connection | None = None
    dst_conn: sqlite3.Connection | None = None
    try:
        src_conn = sqlite3.connect(source_path)
        src_conn.execute("PRAGMA busy_timeout=5000;")
        dst_conn = sqlite3.connect(tmp_path)
        src_conn.backup(dst_conn)
        dst_conn.commit()
    except (sqlite3.Error, OSError) as exc:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise RepositoryUnavailable(f"SQLite backup failed: {exc}") from exc
    finally:
        if dst_conn is not None:
            dst_conn.close()
        if src_conn is not None:
            src_conn.close()

    verify_sqlite_integrity(tmp_path)
    tmp_path.replace(destination_path)
    return destination_path


def restore_database(backup_path: Path, target_path: Path) -> Path:
    """Restore a verified SQLite backup safely into target_path."""
    if not backup_path.exists():
        raise RepositoryUnavailable(f"Backup database does not exist: {backup_path}")

    verify_sqlite_integrity(backup_path)
    target_path.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.NamedTemporaryFile(
        dir=target_path.parent,
        prefix=".restore_",
        suffix=".db",
        delete=False,
    ) as tmp_file:
        staged_path = Path(tmp_file.name)

    src_conn: sqlite3.Connection | None = None
    dst_conn: sqlite3.Connection | None = None
    try:
        src_conn = sqlite3.connect(backup_path)
        dst_conn = sqlite3.connect(staged_path)
        src_conn.backup(dst_conn)
        dst_conn.commit()
    except (sqlite3.Error, OSError) as exc:
        staged_path.unlink(missing_ok=True)
        raise RepositoryUnavailable(f"SQLite restore failed: {exc}") from exc
    finally:
        if dst_conn is not None:
            dst_conn.close()
        if src_conn is not None:
            src_conn.close()

    verify_sqlite_integrity(staged_path)
    staged_path.replace(target_path)
    # Remove stale WAL/SHM sidecars from the replaced file if present
    for sidecar_suffix in ("-wal", "-shm"):
        sidecar = Path(f"{target_path}{sidecar_suffix}")
        sidecar.unlink(missing_ok=True)
    return target_path


def main() -> None:
    """CLI entrypoint for scheduled backup and restore operations."""
    parser = argparse.ArgumentParser(description="SQLite online backup and restore utility.")
    subparsers = parser.add_subparsers(dest="command", required=True)

    backup_cmd = subparsers.add_parser("backup", help="Create a verified SQLite backup.")
    backup_cmd.add_argument("--source", type=Path, required=True, help="Path to active SQLite DB.")
    backup_cmd.add_argument("--dest", type=Path, default=None, help="Destination backup file path.")

    restore_cmd = subparsers.add_parser("restore", help="Restore a verified SQLite backup.")
    restore_cmd.add_argument("--backup", type=Path, required=True, help="Path to backup DB file.")
    restore_cmd.add_argument(
        "--target", type=Path, required=True, help="Destination active DB path."
    )

    args = parser.parse_args()
    if args.command == "backup":
        out = backup_database(args.source, args.dest)
        print(f"Backup created and verified: {out}")
    elif args.command == "restore":
        out = restore_database(args.backup, args.target)
        print(f"Database restored and verified: {out}")


if __name__ == "__main__":
    main()
