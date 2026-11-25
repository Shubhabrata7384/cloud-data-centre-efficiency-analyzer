"""FastAPI application factory, lifecycle management, security middleware, and routing."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.compat import compat_router
from app.api.errors import register_exception_handlers
from app.api.middleware import (
    RateLimitMiddleware,
    RequestBodyLimitMiddleware,
    RequestContextMiddleware,
    SecurityHeadersMiddleware,
)
from app.api.v1 import v1_router
from app.api.v1.health import router as health_router
from app.api.web import web_router
from app.config import Settings, get_settings
from app.logging_config import configure_logging
from app.repository.sqlite_repo import SqliteConfigurationRepository

logger = logging.getLogger(__name__)
STATIC_DIR = Path(__file__).resolve().parent / "static"


def create_app(settings_override: Settings | None = None) -> FastAPI:
    """Create and configure the hardened FastAPI application instance."""
    startup_settings = settings_override or get_settings()
    configure_logging(
        level=startup_settings.log_level,
        log_format=startup_settings.effective_log_format,
    )

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        """Initialize configuration, logging, and repository migrations at startup."""
        active_settings = settings_override or get_settings()
        configure_logging(
            level=active_settings.log_level,
            log_format=active_settings.effective_log_format,
        )
        application.state.settings = active_settings
        application.state.initialized_db_paths = set()

        if active_settings.enable_history_db:
            repo = SqliteConfigurationRepository(active_settings.database_path)
            repo.initialize()
            application.state.repository = repo
            application.state.initialized_db_paths.add(active_settings.database_path)
            logger.info(
                "Initialized SQLite configuration repository at %s",
                active_settings.database_path,
            )
        else:
            application.state.repository = None
            logger.info("History database disabled (ENABLE_HISTORY_DB=false).")

        yield

    docs_url = "/docs" if startup_settings.docs_enabled else None
    redoc_url = "/redoc" if startup_settings.docs_enabled else None
    openapi_url = "/openapi.json" if startup_settings.docs_enabled else None

    application = FastAPI(
        title=startup_settings.app_name,
        description=(
            "Analyze data centre power consumption using PUE, DCiE, Other Facility Power, "
            "multi-configuration comparisons, rule-based recommendations, and optional SQLite history."
        ),
        version="2.0.0",
        lifespan=lifespan,
        docs_url=docs_url,
        redoc_url=redoc_url,
        openapi_url=openapi_url,
    )

    application.state.settings = startup_settings
    application.state.repository = None
    application.state.initialized_db_paths = set()

    # Register middleware inside-out (last added wraps outermost).
    application.add_middleware(
        RateLimitMiddleware,
        enabled=startup_settings.rate_limit_enabled,
        requests_per_minute=startup_settings.rate_limit_requests_per_minute,
        write_requests_per_minute=startup_settings.rate_limit_write_per_minute,
        trusted_proxies=startup_settings.trusted_proxies,
    )
    application.add_middleware(
        RequestBodyLimitMiddleware,
        max_body_bytes=startup_settings.max_body_bytes,
    )
    application.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=startup_settings.effective_allowed_hosts,
    )
    application.add_middleware(
        SecurityHeadersMiddleware,
        hsts_enabled=startup_settings.hsts_enabled,
        trusted_proxies=startup_settings.trusted_proxies,
        allow_dev_hmr_csp=startup_settings.dev_hmr_csp_enabled,
    )
    application.add_middleware(
        RequestContextMiddleware,
        trusted_proxies=startup_settings.trusted_proxies,
    )

    application.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
    application.include_router(web_router)
    application.include_router(health_router)
    application.include_router(v1_router)
    application.include_router(compat_router)

    register_exception_handlers(application)

    return application


app = create_app()
