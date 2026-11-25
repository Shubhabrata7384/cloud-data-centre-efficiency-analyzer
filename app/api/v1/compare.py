"""Version 1 multi-configuration comparison endpoint."""

from fastapi import APIRouter, Depends

from app.api.deps import require_compute_auth
from app.api.mappers import to_calculation_input, to_comparison_response
from app.schemas.requests import CompareConfigurationsRequest
from app.schemas.responses import CompareConfigurationsResponse
from app.services.efficiency_service import evaluate_configuration_comparison

router = APIRouter(tags=["Comparison"])


@router.post(
    "/compare",
    response_model=CompareConfigurationsResponse,
    summary="Compare multiple data centre configurations",
    dependencies=[Depends(require_compute_auth)],
)
async def compare_efficiency(
    payload: CompareConfigurationsRequest,
) -> CompareConfigurationsResponse:
    """Compare two or more named configurations and generate chart data and recommendations."""
    calc_inputs = [to_calculation_input(item) for item in payload.configurations]
    evaluated = evaluate_configuration_comparison(calc_inputs)
    return to_comparison_response(evaluated)
