"""Liveness and readiness health check endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from app.api.deps import get_app_settings, get_history_service
from app.config import Settings
from app.schemas.responses import HealthResponse, LivenessResponse
from app.services.history_service import HistoryService

router = APIRouter(tags=["System"])


@router.get(
    "/health/live",
    response_model=LivenessResponse,
    summary="Process liveness probe",
)
async def health_live(
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> LivenessResponse:
    """Confirm that the FastAPI process is alive and responding."""
    return LivenessResponse(
        status="alive",
        service=settings.app_name,
        environment=settings.app_env,
    )


def _evaluate_readiness(
    settings: Settings,
    history_service: HistoryService,
) -> HealthResponse | JSONResponse:
    db_ok, db_status = history_service.check_readiness()
    payload = HealthResponse(
        status="healthy" if db_ok else "degraded",
        service=settings.app_name,
        environment=settings.app_env,
        database=db_status,
        database_ok=db_ok,
        history_auth_required=settings.history_auth_required,
    )
    if not db_ok:
        content = payload.model_dump()
        content.update(
            {
                "detail": "Database readiness check failed.",
                "code": "DATABASE_UNAVAILABLE",
                "errors": [],
            }
        )
        return JSONResponse(status_code=503, content=content)
    return payload


@router.get(
    "/health/ready",
    response_model=HealthResponse,
    summary="Application and persistence readiness probe",
)
def health_ready(
    settings: Annotated[Settings, Depends(get_app_settings)],
    history_service: Annotated[HistoryService, Depends(get_history_service)],
) -> HealthResponse | JSONResponse:
    """Verify application and database read/write readiness."""
    return _evaluate_readiness(settings, history_service)


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="Readiness check alias",
)
def health_alias(
    settings: Annotated[Settings, Depends(get_app_settings)],
    history_service: Annotated[HistoryService, Depends(get_history_service)],
) -> HealthResponse | JSONResponse:
    """Compatibility alias for /health/ready."""
    return _evaluate_readiness(settings, history_service)
