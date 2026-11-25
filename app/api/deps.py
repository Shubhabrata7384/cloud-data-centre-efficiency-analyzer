"""FastAPI dependency providers for settings, repository, services, and API-key auth."""

import hmac
from collections.abc import Sequence
from pathlib import Path
from typing import Annotated

from fastapi import Depends, Request

from app.api.errors import AppError
from app.config import Settings, get_settings
from app.repository.base import ConfigurationRepository
from app.repository.sqlite_repo import SqliteConfigurationRepository
from app.services.history_service import HistoryService


def get_app_settings(request: Request) -> Settings:
    """Provide active Settings, supporting FastAPI app.dependency_overrides in tests."""
    state_settings = getattr(request.app.state, "settings", None)
    if isinstance(state_settings, Settings):
        return state_settings
    return get_settings()


def get_repository(
    request: Request,
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> ConfigurationRepository | None:
    """Provide configured ConfigurationRepository instance when history DB is enabled."""
    if not settings.enable_history_db:
        return None

    state_repo = getattr(request.app.state, "repository", None)
    if isinstance(state_repo, SqliteConfigurationRepository) and (
        state_repo.db_path == settings.database_path
    ):
        return state_repo

    # Support dynamic settings overrides (e.g. tests overriding get_app_settings)
    repo = SqliteConfigurationRepository(settings.database_path)
    initialized: set[Path] = getattr(request.app.state, "initialized_db_paths", set())
    if settings.database_path not in initialized:
        repo.initialize()
        initialized.add(settings.database_path)
        request.app.state.initialized_db_paths = initialized
    return repo


def get_history_service(
    settings: Annotated[Settings, Depends(get_app_settings)],
    repository: Annotated[ConfigurationRepository | None, Depends(get_repository)],
) -> HistoryService:
    """Provide HistoryService coordinating calculations and persistence."""
    return HistoryService(repository=repository, enabled=settings.enable_history_db)


def _extract_api_key(request: Request) -> str | None:
    auth_header = request.headers.get("authorization")
    if auth_header:
        scheme, _, token = auth_header.partition(" ")
        if scheme.strip().lower() == "bearer" and token.strip():
            return token.strip()
    api_key_header = request.headers.get("x-api-key")
    if api_key_header and api_key_header.strip():
        return api_key_header.strip()
    return None


def _matches_any_key(candidate: str, configured_keys: Sequence[str]) -> bool:
    """Constant-time comparison across all keys without short-circuiting."""
    candidate_bytes = candidate.encode("utf-8")
    matched = False
    for key in configured_keys:
        matched |= hmac.compare_digest(candidate_bytes, key.encode("utf-8"))
    return matched


def _verify_api_key(
    request: Request,
    settings: Settings,
    *,
    allow_readonly: bool,
) -> None:
    provided_key = _extract_api_key(request)
    if not provided_key:
        raise AppError(
            401,
            "Authentication required. Supply X-API-Key or Authorization: Bearer <key>.",
            code="UNAUTHORIZED",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if _matches_any_key(provided_key, settings.api_keys):
        return

    if _matches_any_key(provided_key, settings.readonly_api_keys):
        if allow_readonly:
            return
        raise AppError(
            403,
            "Authenticated API key lacks permission for write operations.",
            code="FORBIDDEN",
        )

    raise AppError(
        401,
        "Invalid API key.",
        code="UNAUTHORIZED",
        headers={"WWW-Authenticate": "Bearer"},
    )


def require_history_read_auth(
    request: Request,
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> None:
    """Enforce authentication on history read endpoints when enabled."""
    if not settings.history_auth_required:
        return
    _verify_api_key(request, settings, allow_readonly=True)


def require_history_write_auth(
    request: Request,
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> None:
    """Enforce write authentication on history creation/deletion endpoints when enabled."""
    if not settings.history_auth_required:
        return
    _verify_api_key(request, settings, allow_readonly=False)


def require_compute_auth(
    request: Request,
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> None:
    """Enforce authentication on compute/comparison endpoints if REQUIRE_AUTH_FOR_COMPUTE=true."""
    if not settings.require_auth_for_compute:
        return
    _verify_api_key(request, settings, allow_readonly=True)
