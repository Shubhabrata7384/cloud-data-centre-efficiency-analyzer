"""Persistence repository interfaces, SQLite adapter, and backup utilities."""

from app.repository.backup import backup_database, restore_database, verify_sqlite_integrity
from app.repository.base import (
    ConfigurationCreate,
    ConfigurationPage,
    ConfigurationRecord,
    ConfigurationRepository,
)
from app.repository.errors import (
    RepositoryError,
    RepositoryIntegrityError,
    RepositoryUnavailable,
)
from app.repository.sqlite_repo import SqliteConfigurationRepository

__all__ = [
    "ConfigurationCreate",
    "ConfigurationPage",
    "ConfigurationRecord",
    "ConfigurationRepository",
    "RepositoryError",
    "RepositoryIntegrityError",
    "RepositoryUnavailable",
    "SqliteConfigurationRepository",
    "backup_database",
    "restore_database",
    "verify_sqlite_integrity",
]
