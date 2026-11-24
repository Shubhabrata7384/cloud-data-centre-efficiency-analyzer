"""FastAPI route definitions for dashboard serving, calculations, comparisons, and history."""

from dataclasses import asdict
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates

from app.config import get_settings
from app.core.calculations import (
    CalculationInput,
    CalculationResult,
    calculate_power_metrics,
    compare_configurations,
)
from app.database import models as db_models
from app.database.db import check_db_health
from app.schemas import (
    CompareConfigurationsRequest,
    CompareConfigurationsResponse,
    ComparisonChartData,
    ConfigurationListResponse,
    DeleteConfigurationResponse,
    HealthResponse,
    NamedConfigurationInput,
    PowerCalculationRequest,
    PowerCalculationResponse,
    RecommendationSchema,
    SavedConfigurationItem,
)
from app.services.recommendations import (
    generate_comparison_recommendations,
    generate_recommendations,
)

TEMPLATES_DIR = Path(__file__).resolve().parent.parent / "templates"
templates = Jinja2Templates(directory=str(TEMPLATES_DIR))

router = APIRouter()


def _to_calculation_input(payload: PowerCalculationRequest) -> CalculationInput:
    """Map validated Pydantic request payload to domain CalculationInput."""
    resolved_it = payload.it_equipment_power
    if resolved_it is None:
        resolved_it = (
            (payload.servers_power or 0.0)
            + (payload.storage_power or 0.0)
            + (payload.networking_power or 0.0)
        )

    return CalculationInput(
        configuration_name=payload.configuration_name,
        unit=payload.unit,
        servers_power=payload.servers_power,
        storage_power=payload.storage_power,
        networking_power=payload.networking_power,
        it_equipment_power=resolved_it,
        cooling_power=payload.cooling_power,
        total_facility_power=payload.total_facility_power,
    )


def _to_calculation_response(result: CalculationResult) -> PowerCalculationResponse:
    """Build API calculation response with rule-based recommendations."""
    recs = [
        RecommendationSchema(**asdict(item))
        for item in generate_recommendations(result)
    ]
    return PowerCalculationResponse(
        configuration_name=result.configuration_name,
        unit=result.unit,
        servers_power=result.servers_power,
        storage_power=result.storage_power,
        networking_power=result.networking_power,
        it_equipment_power=result.it_equipment_power,
        cooling_power=result.cooling_power,
        other_facility_power=result.other_facility_power,
        total_facility_power=result.total_facility_power,
        pue=result.pue,
        dcie=result.dcie,
        it_share_percent=result.it_share_percent,
        cooling_share_percent=result.cooling_share_percent,
        other_share_percent=result.other_share_percent,
        efficiency_tier=result.efficiency_tier,
        efficiency_status=result.efficiency_status,
        pue_explanation=result.pue_explanation,
        dcie_explanation=result.dcie_explanation,
        ideal_pue_note=result.ideal_pue_note,
        recommendations=recs,
    )


@router.get("/", response_class=HTMLResponse, include_in_schema=False)
async def serve_dashboard(request: Request) -> HTMLResponse:
    """Serve the interactive web dashboard."""
    settings = get_settings()
    return templates.TemplateResponse(
        request=request,
        name="index.html",
        context={"app_name": settings.app_name},
    )


@router.get(
    "/health",
    response_model=HealthResponse,
    tags=["System"],
    summary="Application health check",
)
async def health_check() -> HealthResponse:
    """Verify API readiness and optional SQLite storage status."""
    settings = get_settings()
    if settings.enable_history_db:
        db_ok = check_db_health(settings.database_path)
        db_status = "enabled" if db_ok else "error"
    else:
        db_ok = True
        db_status = "disabled"

    return HealthResponse(
        status="healthy" if db_ok else "degraded",
        service=settings.app_name,
        environment=settings.app_env,
        database=db_status,
        database_ok=db_ok,
    )


@router.post(
    "/api/calculate",
    response_model=PowerCalculationResponse,
    tags=["Calculations"],
    summary="Calculate PUE, DCiE, and Other Facility Power",
)
async def calculate_efficiency(
    payload: PowerCalculationRequest,
) -> PowerCalculationResponse:
    """Validate power inputs and calculate PUE, DCiE, facility breakdown, and recommendations."""
    try:
        result = calculate_power_metrics(_to_calculation_input(payload))
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    return _to_calculation_response(result)


@router.post(
    "/api/compare",
    response_model=CompareConfigurationsResponse,
    tags=["Comparison"],
    summary="Compare multiple data centre configurations",
)
async def compare_efficiency(
    payload: CompareConfigurationsRequest,
) -> CompareConfigurationsResponse:
    """Compare two or more named configurations and generate chart data and recommendations."""
    try:
        calc_inputs = [_to_calculation_input(item) for item in payload.configurations]
        comparison = compare_configurations(calc_inputs)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    responses = [_to_calculation_response(res) for res in comparison.results]
    chart_data = ComparisonChartData(
        labels=[res.configuration_name or "" for res in comparison.results],
        pue_values=[res.pue for res in comparison.results],
        dcie_values=[res.dcie for res in comparison.results],
        it_power_values=[res.it_equipment_power for res in comparison.results],
        cooling_power_values=[res.cooling_power for res in comparison.results],
        other_power_values=[res.other_facility_power for res in comparison.results],
    )
    comp_recs = [
        RecommendationSchema(**asdict(item))
        for item in generate_comparison_recommendations(comparison)
    ]

    return CompareConfigurationsResponse(
        unit=comparison.unit,  # type: ignore[arg-type]
        results=responses,
        best_configuration=comparison.best_configuration,
        worst_configuration=comparison.worst_configuration,
        best_pue=comparison.best_pue,
        worst_pue=comparison.worst_pue,
        best_dcie=comparison.best_dcie,
        worst_dcie=comparison.worst_dcie,
        pue_spread=comparison.pue_spread,
        dcie_spread=comparison.dcie_spread,
        equal_it_load=comparison.equal_it_load,
        facility_power_difference=comparison.facility_power_difference,
        chart_data=chart_data,
        recommendations=comp_recs,
    )


@router.get(
    "/api/configurations",
    response_model=ConfigurationListResponse,
    tags=["Configuration History"],
    summary="List saved configurations",
)
async def get_configurations() -> ConfigurationListResponse:
    """Retrieve previously saved configurations from SQLite (if enabled)."""
    settings = get_settings()
    if not settings.enable_history_db:
        return ConfigurationListResponse(enabled=False, count=0, configurations=[])

    records = db_models.list_configurations(settings.database_path)
    items = [SavedConfigurationItem(**record) for record in records]
    return ConfigurationListResponse(
        enabled=True,
        count=len(items),
        configurations=items,
    )


@router.post(
    "/api/configurations",
    response_model=SavedConfigurationItem,
    status_code=status.HTTP_201_CREATED,
    tags=["Configuration History"],
    summary="Save a calculated configuration",
)
async def save_configuration(
    payload: NamedConfigurationInput,
) -> SavedConfigurationItem:
    """Validate inputs, compute metrics on the server, and save to SQLite."""
    settings = get_settings()
    if not settings.enable_history_db:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Configuration history storage is disabled (ENABLE_HISTORY_DB=false).",
        )

    try:
        result = calculate_power_metrics(_to_calculation_input(payload))
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    saved = db_models.create_configuration(
        db_path=settings.database_path,
        configuration_name=payload.configuration_name,
        result=result,
    )
    return SavedConfigurationItem(**saved)


@router.delete(
    "/api/configurations/{config_id}",
    response_model=DeleteConfigurationResponse,
    tags=["Configuration History"],
    summary="Delete a saved configuration",
)
async def remove_configuration(config_id: int) -> DeleteConfigurationResponse:
    """Delete a saved configuration by ID."""
    if config_id <= 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Configuration ID must be a positive integer.",
        )

    settings = get_settings()
    if not settings.enable_history_db:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Configuration history storage is disabled (ENABLE_HISTORY_DB=false).",
        )

    deleted = db_models.delete_configuration(settings.database_path, config_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Configuration with id {config_id} was not found.",
        )

    return DeleteConfigurationResponse(
        deleted=True,
        id=config_id,
        message=f"Configuration {config_id} deleted.",
    )
