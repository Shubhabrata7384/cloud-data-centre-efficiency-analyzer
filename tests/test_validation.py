"""Validation tests covering mathematical invariants and invalid input rejection."""

import math

import pytest
from app.core.calculations import CalculationInput, calculate_power_metrics
from app.core.comparison import compare_configurations
from app.schemas import CompareConfigurationsRequest, PowerCalculationRequest
from pydantic import ValidationError


def test_reject_zero_and_negative_it_power() -> None:
    with pytest.raises(ValidationError):
        PowerCalculationRequest(
            it_equipment_power=0,
            cooling_power=100,
            total_facility_power=500,
        )

    with pytest.raises(ValidationError):
        PowerCalculationRequest(
            it_equipment_power=-50,
            cooling_power=100,
            total_facility_power=500,
        )


def test_reject_zero_combined_it_breakdown() -> None:
    with pytest.raises(ValidationError):
        PowerCalculationRequest(
            servers_power=0,
            storage_power=0,
            networking_power=0,
            cooling_power=50,
            total_facility_power=100,
        )


def test_reject_negative_cooling_and_zero_total_power() -> None:
    with pytest.raises(ValidationError):
        PowerCalculationRequest(
            it_equipment_power=200,
            cooling_power=-1,
            total_facility_power=400,
        )

    with pytest.raises(ValidationError):
        PowerCalculationRequest(
            it_equipment_power=200,
            cooling_power=0,
            total_facility_power=0,
        )


def test_reject_total_facility_power_less_than_it_plus_cooling() -> None:
    with pytest.raises(ValidationError, match="greater than or equal to"):
        PowerCalculationRequest(
            it_equipment_power=500,
            cooling_power=200,
            total_facility_power=650,
        )

    with pytest.raises(ValueError, match="cannot be less than"):
        calculate_power_metrics(
            CalculationInput(
                it_equipment_power=500,
                cooling_power=200,
                total_facility_power=699.99,
            )
        )


def test_reject_mismatched_it_total_and_breakdown() -> None:
    with pytest.raises(ValidationError, match="must equal"):
        PowerCalculationRequest(
            servers_power=300,
            storage_power=100,
            networking_power=50,
            it_equipment_power=500,
            cooling_power=200,
            total_facility_power=800,
        )


@pytest.mark.parametrize(
    "bad_value",
    [math.nan, math.inf, -math.inf, True, False, "", "   ", "abc", None],
)
def test_reject_non_finite_boolean_and_empty_inputs(bad_value: object) -> None:
    with pytest.raises(ValidationError):
        PowerCalculationRequest(
            it_equipment_power=500,
            cooling_power=bad_value,  # type: ignore[arg-type]
            total_facility_power=800,
        )


def test_reject_manual_pue_or_dcie_fields() -> None:
    with pytest.raises(ValidationError):
        PowerCalculationRequest(
            it_equipment_power=500,
            cooling_power=200,
            total_facility_power=800,
            pue=1.2,  # type: ignore[call-arg]
        )

    with pytest.raises(ValidationError):
        PowerCalculationRequest(
            it_equipment_power=500,
            cooling_power=200,
            total_facility_power=800,
            dcie=85.0,  # type: ignore[call-arg]
        )


def test_reject_invalid_comparison_requests() -> None:
    # Single configuration is rejected
    with pytest.raises(ValidationError):
        CompareConfigurationsRequest(
            configurations=[
                {
                    "configuration_name": "Only One",
                    "it_equipment_power": 500,
                    "cooling_power": 200,
                    "total_facility_power": 800,
                }
            ]
        )

    # Mixed units rejected
    with pytest.raises(ValidationError, match="same power unit"):
        CompareConfigurationsRequest(
            configurations=[
                {
                    "configuration_name": "Config A",
                    "unit": "kW",
                    "it_equipment_power": 500,
                    "cooling_power": 200,
                    "total_facility_power": 800,
                },
                {
                    "configuration_name": "Config B",
                    "unit": "MW",
                    "it_equipment_power": 5,
                    "cooling_power": 2,
                    "total_facility_power": 8,
                },
            ]
        )

    # Duplicate names rejected
    with pytest.raises(ValidationError, match="Duplicate"):
        CompareConfigurationsRequest(
            configurations=[
                {
                    "configuration_name": "Baseline",
                    "it_equipment_power": 500,
                    "cooling_power": 200,
                    "total_facility_power": 800,
                },
                {
                    "configuration_name": "baseline",
                    "it_equipment_power": 500,
                    "cooling_power": 150,
                    "total_facility_power": 750,
                },
            ]
        )

    # Core comparison rejects fewer than 2 items
    with pytest.raises(ValueError):
        compare_configurations(
            [
                CalculationInput(
                    configuration_name="Single",
                    it_equipment_power=500,
                    cooling_power=200,
                    total_facility_power=800,
                )
            ]
        )
