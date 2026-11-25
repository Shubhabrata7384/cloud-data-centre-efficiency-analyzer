"""Uvicorn launcher reading configuration from environment variables."""

import uvicorn
from app.config import get_settings


def main() -> None:
    """Start the FastAPI application server."""
    settings = get_settings()
    uvicorn.run(
        "app.main:app",
        host=settings.host,
        port=settings.port,
        reload=(settings.app_env == "development"),
        log_level=settings.log_level,
        proxy_headers=True,
        forwarded_allow_ips=",".join(settings.trusted_proxies),
    )


if __name__ == "__main__":
    main()
