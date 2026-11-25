"""Shared request/response mappers for API v1 and legacy compatibility routes."""

from dataclasses import asdict
from decimal import Decimal

from app.core.calculations import CalculationInput, CalculationResult
from app.core.numeric import decimal_context
from app.core.recommendations import Recommendation
from app.repository.base import ConfigurationRecord
from app.schemas.requests import PowerCalculationRequest
from app.schemas.responses import (
    CompareConfigurationsResponse,
    ComparisonChartData,
    PowerCalculationResponse,
    RecommendationSchema,
    SavedConfigurationItem,
)
from app.services.efficiency_service import EvaluatedComparison


def to_calculation_input(payload: PowerCalculationRequest) -> CalculationInput:
    """Map validated Pydantic request payload to Decimal CalculationInput."""
    resolved_it = payload.it_equipment_power
    if resolved_it is None:
        with decimal_context():
            parts = [
                v
                for v in (
                    payload.servers_power,
                    payload.storage_power,
                    payload.networking_power,
                )
                if v is not None
            ]
            resolved_it = sum(parts, Decimal("0"))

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


def to_calculation_response(
    result: CalculationResult,
    recommendations: list[Recommendation],
) -> PowerCalculationResponse:
    """Build PowerCalculationResponse from CalculationResult and domain recommendations."""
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
        recommendations=[RecommendationSchema(**asdict(item)) for item in recommendations],
    )


def to_comparison_response(evaluated: EvaluatedComparison) -> CompareConfigurationsResponse:
    """Build CompareConfigurationsResponse from EvaluatedComparison."""
    comparison = evaluated.comparison
    responses = [
        to_calculation_response(res, recs)
        for res, recs in zip(comparison.results, evaluated.item_recommendations, strict=True)
    ]
    chart_data = ComparisonChartData(
        labels=[res.configuration_name or "" for res in comparison.results],
        pue_values=[res.pue for res in comparison.results],
        dcie_values=[res.dcie for res in comparison.results],
        it_power_values=[res.it_equipment_power for res in comparison.results],
        cooling_power_values=[res.cooling_power for res in comparison.results],
        other_power_values=[res.other_facility_power for res in comparison.results],
    )
    comp_recs = [
        RecommendationSchema(**asdict(item)) for item in evaluated.comparison_recommendations
    ]
    return CompareConfigurationsResponse(
        unit=comparison.unit,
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
        is_tie=comparison.is_tie,
        chart_data=chart_data,
        recommendations=comp_recs,
    )


def to_saved_configuration_item(record: ConfigurationRecord) -> SavedConfigurationItem:
    """Map repository ConfigurationRecord to SavedConfigurationItem schema."""
    return SavedConfigurationItem(
        id=record.id,
        configuration_name=record.configuration_name,
        unit=record.unit,
        servers_power=record.servers_power,
        storage_power=record.storage_power,
        networking_power=record.networking_power,
        it_equipment_power=record.it_equipment_power,
        cooling_power=record.cooling_power,
        other_facility_power=record.other_facility_power,
        total_facility_power=record.total_facility_power,
        pue=record.pue,
        dcie=record.dcie,
        it_share_percent=record.it_share_percent,
        cooling_share_percent=record.cooling_share_percent,
        other_share_percent=record.other_share_percent,
        efficiency_tier=record.efficiency_tier,
        efficiency_status=record.efficiency_status,
        created_at=record.created_at,
    )
