"""Typed application configuration backed by pydantic-settings."""

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any, Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent

_ENV_KEYS = (
    "APP_NAME",
    "APP_ENV",
    "LOG_LEVEL",
    "LOG_FORMAT",
    "HOST",
    "PORT",
    "ENABLE_HISTORY_DB",
    "DATABASE_PATH",
    "API_KEYS",
    "READONLY_API_KEYS",
    "REQUIRE_AUTH_FOR_HISTORY",
    "REQUIRE_AUTH_FOR_COMPUTE",
    "ALLOWED_HOSTS",
    "TRUSTED_PROXIES",
    "ENABLE_DOCS",
    "ENABLE_SPA",
    "SERVE_SPA_AT_ROOT",
    "VITE_HMR_CSP",
    "APP_VERSION",
    "BUILD_ID",
    "MAX_BODY_BYTES",
    "RATE_LIMIT_ENABLED",
    "RATE_LIMIT_REQUESTS_PER_MINUTE",
    "RATE_LIMIT_WRITE_PER_MINUTE",
    "HSTS_ENABLED",
)

CommaList = Annotated[list[str], NoDecode]


def _parse_string_list(value: Any) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            return []
        if stripped.startswith("["):
            parsed = json.loads(stripped)
            if not isinstance(parsed, list):
                raise ValueError("Expected a JSON list of strings.")
            return [str(item).strip() for item in parsed if str(item).strip()]
        return [item.strip() for item in stripped.split(",") if item.strip()]
    if isinstance(value, (list, tuple, set)):
        return [str(item).strip() for item in value if str(item).strip()]
    raise ValueError("Expected a comma-separated string or list of strings.")


class Settings(BaseSettings):
    """Validated runtime settings for FastAPI server, security, logging, and storage."""

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "Cloud-Based Data Centre Power Consumption and Efficiency Analyzer"
    app_version: str = "2.0.0"
    build_id: str = "local"
    app_env: Literal["development", "test", "staging", "production"] = "development"
    log_level: Literal["critical", "error", "warning", "info", "debug"] = "info"
    log_format: Literal["auto", "json", "text"] = "auto"

    host: str = "127.0.0.1"
    port: int = Field(default=8000, ge=1, le=65535)

    enable_history_db: bool = True
    database_path: Path = Path("data/configurations.db")

    api_keys: CommaList = Field(default_factory=list)
    readonly_api_keys: CommaList = Field(default_factory=list)
    require_auth_for_history: bool | None = None
    require_auth_for_compute: bool = False

    allowed_hosts: CommaList = Field(default_factory=list)
    trusted_proxies: CommaList = Field(default_factory=lambda: ["127.0.0.1"])
    enable_docs: bool | None = None
    enable_spa: bool = True
    serve_spa_at_root: bool = True
    vite_hmr_csp: bool = False

    max_body_bytes: int = Field(default=65536, ge=1024, le=10_485_760)
    rate_limit_enabled: bool = False
    rate_limit_requests_per_minute: int = Field(default=120, ge=1, le=100_000)
    rate_limit_write_per_minute: int = Field(default=30, ge=1, le=100_000)
    hsts_enabled: bool = True

    @field_validator("app_env", "log_level", "log_format", mode="before")
    @classmethod
    def _normalize_lowercase(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("app_name", "app_version", "build_id", "host", mode="before")
    @classmethod
    def _strip_strings(cls, value: Any) -> Any:
        if isinstance(value, str):
            cleaned = value.strip()
            if not cleaned:
                raise ValueError("Configuration string value cannot be empty.")
            return cleaned
        return value

    @field_validator("database_path", mode="before")
    @classmethod
    def _resolve_db_path(cls, value: Any) -> Path:
        raw = Path(str(value).strip())
        if not str(raw):
            raise ValueError("DATABASE_PATH cannot be empty.")
        return raw if raw.is_absolute() else BASE_DIR / raw

    @field_validator(
        "api_keys",
        "readonly_api_keys",
        "allowed_hosts",
        "trusted_proxies",
        mode="before",
    )
    @classmethod
    def _parse_lists(cls, value: Any) -> list[str]:
        return _parse_string_list(value)

    @model_validator(mode="after")
    def _validate_security_invariants(self) -> "Settings":
        if self.is_production and self.history_auth_required and not self.api_keys:
            raise ValueError(
                "Production authentication is enabled but API_KEYS is not configured. "
                "Set API_KEYS or explicitly disable history auth."
            )
        if self.is_production and self.require_auth_for_compute and not self.api_keys:
            raise ValueError(
                "REQUIRE_AUTH_FOR_COMPUTE=true in production requires at least one API key in API_KEYS."
            )
        if not self.is_production and (
            (self.require_auth_for_history is True or self.require_auth_for_compute)
            and not (self.api_keys or self.readonly_api_keys)
        ):
            raise ValueError("Authentication was explicitly enabled without configuring API_KEYS.")
        return self

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def dev_hmr_csp_enabled(self) -> bool:
        """Enable Vite HMR CSP relaxation only when both development conditions hold."""
        return self.app_env == "development" and self.vite_hmr_csp

    @property
    def docs_enabled(self) -> bool:
        if self.enable_docs is not None:
            return self.enable_docs
        return not self.is_production

    @property
    def history_auth_required(self) -> bool:
        if self.require_auth_for_history is not None:
            return self.require_auth_for_history
        return self.is_production

    @property
    def effective_log_format(self) -> Literal["json", "text"]:
        if self.log_format != "auto":
            return self.log_format
        return "json" if self.is_production else "text"

    @property
    def effective_allowed_hosts(self) -> list[str]:
        if self.allowed_hosts:
            return self.allowed_hosts
        if self.is_production:
            return ["127.0.0.1", "localhost"]
        return ["127.0.0.1", "localhost", "testserver"]


@lru_cache(maxsize=16)
def _load_settings_cached(env_snapshot: tuple[tuple[str, str | None], ...]) -> Settings:
    del env_snapshot  # Snapshot serves as a deterministic cache key for test isolation.
    return Settings()


def get_settings() -> Settings:
    """Return cached validated Settings, invalidating automatically if env vars change."""
    snapshot = tuple((key, os.environ.get(key)) for key in _ENV_KEYS)
    return _load_settings_cached(snapshot)


def clear_settings_cache() -> None:
    """Clear the cached Settings instance."""
    _load_settings_cached.cache_clear()
