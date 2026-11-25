"""Version 1 single-configuration calculation endpoint."""

from fastapi import APIRouter, Depends

from app.api.deps import require_compute_auth
from app.api.mappers import to_calculation_input, to_calculation_response
from app.schemas.requests import PowerCalculationRequest
from app.schemas.responses import PowerCalculationResponse
from app.services.efficiency_service import evaluate_single_configuration

router = APIRouter(tags=["Calculations"])


@router.post(
    "/calculate",
    response_model=PowerCalculationResponse,
    summary="Calculate PUE, DCiE, and Other Facility Power",
    dependencies=[Depends(require_compute_auth)],
)
async def calculate_efficiency(
    payload: PowerCalculationRequest,
) -> PowerCalculationResponse:
    """Validate power inputs and calculate PUE, DCiE, facility breakdown, and recommendations."""
    evaluated = evaluate_single_configuration(to_calculation_input(payload))
    return to_calculation_response(evaluated.result, evaluated.recommendations)
