"""Application configuration loaded from environment variables."""

from dataclasses import dataclass
import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

# Load .env from project root when present without overriding explicit env vars
load_dotenv(BASE_DIR / ".env", override=False)


def _parse_bool(value: str | None, default: bool = True) -> bool:
    """Parse common boolean environment variable values safely."""
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _parse_int(value: str | None, default: int) -> int:
    """Parse integer environment values with a safe fallback."""
    if value is None or not value.strip():
        return default
    try:
        return int(value.strip())
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    """Runtime configuration for the FastAPI server and optional SQLite DB."""

    app_name: str
    app_env: str
    log_level: str
    host: str
    port: int
    enable_history_db: bool
    database_path: Path


def get_settings() -> Settings:
    """Build current settings from environment variables."""
    raw_db_path = os.getenv("DATABASE_PATH", "data/configurations.db").strip()
    db_path = Path(raw_db_path)
    if not db_path.is_absolute():
        db_path = BASE_DIR / db_path

    return Settings(
        app_name=os.getenv(
            "APP_NAME",
            "Cloud-Based Data Centre Power Consumption and Efficiency Analyzer",
        ).strip(),
        app_env=os.getenv("APP_ENV", "development").strip().lower(),
        log_level=os.getenv("LOG_LEVEL", "info").strip().lower(),
        host=os.getenv("HOST", "127.0.0.1").strip(),
        port=_parse_int(os.getenv("PORT"), 8000),
        enable_history_db=_parse_bool(os.getenv("ENABLE_HISTORY_DB"), default=True),
        database_path=db_path,
    )
