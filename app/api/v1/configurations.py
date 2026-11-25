"""Version 1 configuration history CRUD endpoints (sync threadpool handlers)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response

from app.api.deps import (
    get_history_service,
    require_history_read_auth,
    require_history_write_auth,
)
from app.api.errors import AppError
from app.api.mappers import to_calculation_input, to_saved_configuration_item
from app.schemas.requests import NamedConfigurationInput
from app.schemas.responses import (
    ConfigurationPageResponse,
    DeleteConfigurationResponse,
    SavedConfigurationItem,
)
from app.services.history_service import HistoryService

router = APIRouter(prefix="/configurations", tags=["Configuration History"])


def _validate_positive_id(config_id: int) -> None:
    if config_id <= 0:
        raise AppError(
            422,
            "Configuration ID must be a positive integer.",
            code="VALIDATION_ERROR",
            errors=[
                {"field": "config_id", "message": "Configuration ID must be a positive integer."}
            ],
        )


@router.get(
    "",
    response_model=ConfigurationPageResponse,
    summary="List saved configurations (paginated)",
    dependencies=[Depends(require_history_read_auth)],
)
def list_configurations(
    history_service: Annotated[HistoryService, Depends(get_history_service)],
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> ConfigurationPageResponse:
    """Retrieve a paginated slice of saved configurations ordered newest-first."""
    page = history_service.list_configurations(limit=limit, offset=offset)
    if page is None:
        return ConfigurationPageResponse(
            enabled=False,
            items=[],
            total=0,
            limit=limit,
            offset=offset,
        )

    return ConfigurationPageResponse(
        enabled=True,
        items=[to_saved_configuration_item(record) for record in page.items],
        total=page.total,
        limit=page.limit,
        offset=page.offset,
    )


@router.get(
    "/{config_id}",
    response_model=SavedConfigurationItem,
    summary="Get a single saved configuration",
    dependencies=[Depends(require_history_read_auth)],
)
def get_configuration(
    config_id: int,
    history_service: Annotated[HistoryService, Depends(get_history_service)],
) -> SavedConfigurationItem:
    """Retrieve one saved configuration by primary key."""
    _validate_positive_id(config_id)
    record = history_service.get_configuration(config_id)
    if record is None:
        raise AppError(
            404,
            f"Configuration with id {config_id} was not found.",
            code="NOT_FOUND",
        )
    return to_saved_configuration_item(record)


@router.post(
    "",
    response_model=SavedConfigurationItem,
    status_code=201,
    summary="Save a calculated configuration",
    dependencies=[Depends(require_history_write_auth)],
)
def create_configuration(
    payload: NamedConfigurationInput,
    response: Response,
    history_service: Annotated[HistoryService, Depends(get_history_service)],
) -> SavedConfigurationItem:
    """Validate inputs, compute metrics on the server, and save to storage."""
    saved = history_service.save_configuration(
        configuration_name=payload.configuration_name,
        calc_input=to_calculation_input(payload),
    )
    response.headers["Location"] = f"/api/v1/configurations/{saved.id}"
    return to_saved_configuration_item(saved)


@router.delete(
    "/{config_id}",
    response_model=DeleteConfigurationResponse,
    summary="Delete a saved configuration",
    dependencies=[Depends(require_history_write_auth)],
)
def delete_configuration(
    config_id: int,
    history_service: Annotated[HistoryService, Depends(get_history_service)],
) -> DeleteConfigurationResponse:
    """Delete a saved configuration by ID."""
    _validate_positive_id(config_id)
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
