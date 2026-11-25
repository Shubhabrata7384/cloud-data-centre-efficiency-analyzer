"""Deprecated /api/* compatibility aliases maintained for one release cycle."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response

from app.api.deps import (
    get_history_service,
    require_compute_auth,
    require_history_read_auth,
    require_history_write_auth,
)
from app.api.errors import AppError
from app.api.mappers import (
    to_calculation_input,
    to_calculation_response,
    to_comparison_response,
    to_saved_configuration_item,
)
from app.schemas.requests import (
    CompareConfigurationsRequest,
    NamedConfigurationInput,
    PowerCalculationRequest,
)
from app.schemas.responses import (
    CompareConfigurationsResponse,
    ConfigurationListResponse,
    DeleteConfigurationResponse,
    PowerCalculationResponse,
    SavedConfigurationItem,
)
from app.services.efficiency_service import (
    evaluate_configuration_comparison,
    evaluate_single_configuration,
)
from app.services.history_service import HistoryService

compat_router = APIRouter(prefix="/api", tags=["Deprecated Compatibility (/api)"])


def _set_deprecation_headers(response: Response, successor: str) -> None:
    response.headers["Deprecation"] = "true"
    response.headers["Link"] = f'<{successor}>; rel="successor-version"'


@compat_router.post(
    "/calculate",
    response_model=PowerCalculationResponse,
    deprecated=True,
    dependencies=[Depends(require_compute_auth)],
)
async def legacy_calculate_efficiency(
    payload: PowerCalculationRequest,
    response: Response,
) -> PowerCalculationResponse:
    """Deprecated alias for POST /api/v1/calculate."""
    _set_deprecation_headers(response, "/api/v1/calculate")
    evaluated = evaluate_single_configuration(to_calculation_input(payload))
    return to_calculation_response(evaluated.result, evaluated.recommendations)


@compat_router.post(
    "/compare",
    response_model=CompareConfigurationsResponse,
    deprecated=True,
    dependencies=[Depends(require_compute_auth)],
)
async def legacy_compare_efficiency(
    payload: CompareConfigurationsRequest,
    response: Response,
) -> CompareConfigurationsResponse:
    """Deprecated alias for POST /api/v1/compare."""
    _set_deprecation_headers(response, "/api/v1/compare")
    calc_inputs = [to_calculation_input(item) for item in payload.configurations]
    evaluated = evaluate_configuration_comparison(calc_inputs)
    return to_comparison_response(evaluated)


@compat_router.get(
    "/configurations",
    response_model=ConfigurationListResponse,
    deprecated=True,
    dependencies=[Depends(require_history_read_auth)],
)
def legacy_get_configurations(
    response: Response,
    history_service: Annotated[HistoryService, Depends(get_history_service)],
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> ConfigurationListResponse:
    """Deprecated alias for GET /api/v1/configurations preserving legacy response shape."""
    _set_deprecation_headers(response, "/api/v1/configurations")
    page = history_service.list_configurations(limit=limit, offset=offset)
    if page is None:
        return ConfigurationListResponse(enabled=False, count=0, configurations=[])

    items = [to_saved_configuration_item(record) for record in page.items]
    return ConfigurationListResponse(enabled=True, count=len(items), configurations=items)


@compat_router.get(
    "/configurations/{config_id}",
    response_model=SavedConfigurationItem,
    deprecated=True,
    dependencies=[Depends(require_history_read_auth)],
)
def legacy_get_configuration(
    config_id: int,
    response: Response,
    history_service: Annotated[HistoryService, Depends(get_history_service)],
) -> SavedConfigurationItem:
    """Deprecated alias for GET /api/v1/configurations/{config_id}."""
    _set_deprecation_headers(response, f"/api/v1/configurations/{config_id}")
    if config_id <= 0:
        raise AppError(
            422,
            "Configuration ID must be a positive integer.",
            code="VALIDATION_ERROR",
            errors=[
                {"field": "config_id", "message": "Configuration ID must be a positive integer."}
            ],
        )
    record = history_service.get_configuration(config_id)
    if record is None:
        raise AppError(
            404,
            f"Configuration with id {config_id} was not found.",
            code="NOT_FOUND",
        )
    return to_saved_configuration_item(record)


@compat_router.post(
    "/configurations",
    response_model=SavedConfigurationItem,
    status_code=201,
    deprecated=True,
    dependencies=[Depends(require_history_write_auth)],
)
def legacy_save_configuration(
    payload: NamedConfigurationInput,
    response: Response,
    history_service: Annotated[HistoryService, Depends(get_history_service)],
) -> SavedConfigurationItem:
    """Deprecated alias for POST /api/v1/configurations."""
    _set_deprecation_headers(response, "/api/v1/configurations")
    saved = history_service.save_configuration(
        configuration_name=payload.configuration_name,
        calc_input=to_calculation_input(payload),
    )
    response.headers["Location"] = f"/api/configurations/{saved.id}"
    return to_saved_configuration_item(saved)


@compat_router.delete(
    "/configurations/{config_id}",
    response_model=DeleteConfigurationResponse,
    deprecated=True,
    dependencies=[Depends(require_history_write_auth)],
)
def legacy_remove_configuration(
    config_id: int,
    response: Response,
    history_service: Annotated[HistoryService, Depends(get_history_service)],
) -> DeleteConfigurationResponse:
    """Deprecated alias for DELETE /api/v1/configurations/{config_id}."""
    _set_deprecation_headers(response, f"/api/v1/configurations/{config_id}")
    if config_id <= 0:
        raise AppError(
            422,
            "Configuration ID must be a positive integer.",
            code="VALIDATION_ERROR",
            errors=[
                {"field": "config_id", "message": "Configuration ID must be a positive integer."}
            ],
        )
    deleted = history_service.delete_configuration(config_id)
    if not deleted:
        raise AppError(
            404,
            f"Configuration with id {config_id} was not found.",
            code="NOT_FOUND",
        )
    return DeleteConfigurationResponse(
        deleted=True,
        id=config_id,
        message=f"Configuration {config_id} deleted.",
    )
