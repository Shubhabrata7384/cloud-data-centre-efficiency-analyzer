"""Unit and Hypothesis property-based tests for Decimal core, units, and schemas."""

import math
from decimal import Decimal

import pytest
from app.core.calculations import (
    CalculationInput,
    calculate_power_metrics,
    classify_efficiency,
    resolve_it_equipment_power,
)
from app.core.comparison import compare_configurations
from app.core.exceptions import CalculationRangeError, DomainValidationError
from app.core.numeric import (
    allocate_percentage_shares,
    format_pue_for_display,
    quantize_decimal,
    round_percentage,
    to_decimal,
)
from app.core.recommendations import generate_comparison_recommendations, generate_recommendations
from app.core.units import UNIT_MAX_POWER, validate_unit
from app.schemas.requests import CompareConfigurationsRequest, PowerCalculationRequest
from hypothesis import given, settings
from hypothesis import strategies as st
from pydantic import ValidationError

# Property-based strategies spanning valid physical scales across W, kW, MW
_unit_strategy = st.sampled_from(["W", "kW", "MW"])
_valid_triple = _unit_strategy.flatmap(
    lambda unit: st.tuples(
        st.just(unit),
        st.decimals(
            min_value=Decimal("0.0001"),
            max_value=UNIT_MAX_POWER[unit] / Decimal("3"),
            places=6,
            allow_nan=False,
            allow_infinity=False,
        ),
        st.decimals(
            min_value=Decimal("0"),
            max_value=UNIT_MAX_POWER[unit] / Decimal("3"),
            places=6,
            allow_nan=False,
            allow_infinity=False,
        ),
        st.decimals(
            min_value=Decimal("0"),
            max_value=UNIT_MAX_POWER[unit] / Decimal("3"),
            places=6,
            allow_nan=False,
            allow_infinity=False,
        ),
    )
)


@given(data=_valid_triple)
@settings(max_examples=120)
def test_property_power_and_pue_invariants(
    data: tuple[str, Decimal, Decimal, Decimal],
) -> None:
    """Verify mathematical invariants for arbitrary valid inputs across all units."""
    unit, it_power, cooling_power, extra_other = data
    total_power = it_power + cooling_power + extra_other

    req = PowerCalculationRequest(
        unit=unit,
        it_equipment_power=it_power,
        cooling_power=cooling_power,
        total_facility_power=total_power,
    )
    res = calculate_power_metrics(
        CalculationInput(
            unit=req.unit,
            it_equipment_power=req.it_equipment_power,  # type: ignore[arg-type]
            cooling_power=req.cooling_power,
            total_facility_power=req.total_facility_power,
        )
    )

    # 1. Power balance holds within output 6-decimal quantization tolerance
    reconstructed = res.it_equipment_power + res.cooling_power + res.other_facility_power
    assert abs(reconstructed - res.total_facility_power) <= Decimal("0.000002")

    # 2. PUE >= 1.0000 and exact raw_pue >= 1
    assert res.raw_pue >= Decimal("1")
    assert res.pue >= Decimal("1.0000")

    # 3. Shares sum exactly to 100.00
    assert (res.it_share_percent + res.cooling_share_percent + res.other_share_percent) == Decimal(
        "100.00"
    )

    # 4. Rounded DCiE matches 100 / raw_pue within rounding precision
    expected_dcie = round_percentage(Decimal("100") / res.raw_pue)
    assert abs(res.dcie - expected_dcie) <= Decimal("0.01")


@given(
    unit=_unit_strategy,
    factor=st.decimals(
        min_value=Decimal("1.000001"),
        max_value=Decimal("1000"),
        places=6,
        allow_nan=False,
        allow_infinity=False,
    ),
)
@settings(max_examples=60)
def test_property_rejects_above_unit_ceiling(unit: str, factor: Decimal) -> None:
    """Values above the 1 TW unit ceiling must never reach calculation as valid requests."""
    over = UNIT_MAX_POWER[unit] * factor  # type: ignore[index]
    with pytest.raises(ValidationError):
        PowerCalculationRequest(
            unit=unit,  # type: ignore[arg-type]
            it_equipment_power=1,
            cooling_power=0,
            total_facility_power=over,
        )


@pytest.mark.parametrize(
    ("unit", "max_val"),
    [
        ("W", Decimal("1000000000000")),
        ("kW", Decimal("1000000000")),
        ("MW", Decimal("1000000")),
    ],
)
def test_unit_ceiling_boundary_exact(unit: str, max_val: Decimal) -> None:
    """Exact 1 TW boundary succeeds; +0.000001 over boundary fails with CalculationRangeError."""
    req = PowerCalculationRequest(
        unit=unit,  # type: ignore[arg-type]
        it_equipment_power=max_val,
        cooling_power=0,
        total_facility_power=max_val,
    )
    res = calculate_power_metrics(
        CalculationInput(
            unit=req.unit,
            it_equipment_power=req.it_equipment_power,  # type: ignore[arg-type]
            cooling_power=req.cooling_power,
            total_facility_power=req.total_facility_power,
        )
    )
    assert res.pue == Decimal("1.0000")

    with pytest.raises(ValidationError):
        PowerCalculationRequest(
            unit=unit,  # type: ignore[arg-type]
            it_equipment_power=max_val,
            cooling_power=0,
            total_facility_power=max_val + Decimal("0.000001"),
        )


def test_numeric_edge_cases_and_exceptions() -> None:
    with pytest.raises(DomainValidationError):
        to_decimal(None, "Power")
    with pytest.raises(DomainValidationError):
        to_decimal(True, "Power")
    with pytest.raises(DomainValidationError):
        to_decimal(math.nan, "Power")
    with pytest.raises(DomainValidationError):
        to_decimal("   ", "Power")
    with pytest.raises(DomainValidationError):
        to_decimal("Infinity", "Power")
    with pytest.raises(DomainValidationError):
        to_decimal(object(), "Power")
    with pytest.raises(CalculationRangeError):
        to_decimal("1e200", "Power")

    # Negative zero normalizes cleanly
    assert format(quantize_decimal(Decimal("-0.0000001"), 6), "f") == "0.000000"

    # Overflow/InvalidOperation inside quantize translates to CalculationRangeError
    with pytest.raises(CalculationRangeError):
        quantize_decimal(Decimal("1e60"), 6)

    assert allocate_percentage_shares([], Decimal("1")) == []
    with pytest.raises(DomainValidationError):
        allocate_percentage_shares([Decimal("1")], Decimal("0"))

    # Extremely small PUE above 1 (> 1e-12) formats non-1.00 string cleanly
    pue_str, ov_str = format_pue_for_display(Decimal("1.0000000000001"))
    assert pue_str != "1.00"
    assert ov_str != "0.00"


def test_core_validation_and_recommendation_branches() -> None:
    assert validate_unit("W") == "W"
    with pytest.raises(DomainValidationError):
        validate_unit("BTU")

    with pytest.raises(DomainValidationError):
        classify_efficiency(Decimal("0.99"))

    with pytest.raises(DomainValidationError):
        resolve_it_equipment_power()

    with pytest.raises(DomainValidationError):
        resolve_it_equipment_power(it_equipment_power=0)

    with pytest.raises(DomainValidationError):
        resolve_it_equipment_power(servers_power=-1)

    with pytest.raises(DomainValidationError):
        resolve_it_equipment_power(servers_power=0, storage_power=0)

    with pytest.raises(DomainValidationError):
        resolve_it_equipment_power(servers_power=100, it_equipment_power=105)

    # Zero cooling and moderate overhead triggers expected advisory cards
    res = calculate_power_metrics(
        CalculationInput(
            servers_power=100,
            storage_power=100,
            networking_power=50,
            cooling_power=0,
            total_facility_power=300,
            unit="kW",
        )
    )
    recs = generate_recommendations(res)
    titles = {r.title for r in recs}
    assert "Zero Cooling Power Entered" in titles
    assert "Investigate Non-IT Facility Overhead" in titles
    assert any("tie for the largest share" in r.message for r in recs)

    # Comparison core direct validations
    with pytest.raises(DomainValidationError):
        compare_configurations(
            [
                CalculationInput(
                    configuration_name="Same",
                    it_equipment_power=500,
                    cooling_power=200,
                    total_facility_power=800,
                ),
                CalculationInput(
                    configuration_name="same",
                    it_equipment_power=500,
                    cooling_power=150,
                    total_facility_power=750,
                ),
            ]
        )

    with pytest.raises(DomainValidationError):
        compare_configurations(
            [
                CalculationInput(
                    configuration_name="",
                    it_equipment_power=500,
                    cooling_power=200,
                    total_facility_power=800,
                ),
                CalculationInput(
                    configuration_name="B",
                    it_equipment_power=500,
                    cooling_power=150,
                    total_facility_power=750,
                ),
            ]
        )

    with pytest.raises(DomainValidationError):
        compare_configurations(
            [
                CalculationInput(
                    configuration_name="A",
                    unit="kW",
                    it_equipment_power=500,
                    cooling_power=200,
                    total_facility_power=800,
                ),
                CalculationInput(
                    configuration_name="B",
                    unit="MW",
                    it_equipment_power=5,
                    cooling_power=2,
                    total_facility_power=8,
                ),
            ]
        )

    # Tied comparison + high cooling/other share comparison recommendations
    tied = compare_configurations(
        [
            CalculationInput(
                configuration_name="Tied A",
                it_equipment_power=500,
                cooling_power=300,
                total_facility_power=1000,
            ),
            CalculationInput(
                configuration_name="Tied B",
                it_equipment_power=500,
                cooling_power=300,
                total_facility_power=1000,
            ),
        ]
    )
    assert tied.is_tie is True
    comp_recs = generate_comparison_recommendations(tied)
    assert any(r.title == "Equivalent Efficiency Across Configurations" for r in comp_recs)
    assert any("Highest Cooling Share" in r.title for r in comp_recs)
    assert any("Elevated Non-IT Overhead" in r.title for r in comp_recs)

    # Whitespace-only name in NamedConfigurationInput fails validation
    with pytest.raises(ValidationError):
        CompareConfigurationsRequest(
            configurations=[
                {
                    "configuration_name": "   ",
                    "it_equipment_power": 500,
                    "cooling_power": 200,
                    "total_facility_power": 800,
                },
                {
                    "configuration_name": "Valid",
                    "it_equipment_power": 500,
                    "cooling_power": 150,
                    "total_facility_power": 750,
                },
            ]
        )

    # Blank optional strings in PowerCalculationRequest coerce cleanly to None
    blank_opt = PowerCalculationRequest(
        servers_power="500",
        storage_power="  ",
        networking_power="",
        it_equipment_power=" ",
        cooling_power="200",
        total_facility_power="800",
    )
    assert blank_opt.storage_power is None
    assert blank_opt.networking_power is None
    assert blank_opt.it_equipment_power is None

    # Core negative cooling / zero total direct call guards
    with pytest.raises(DomainValidationError):
        calculate_power_metrics(
            CalculationInput(it_equipment_power=100, cooling_power=-5, total_facility_power=200)
        )
    with pytest.raises(DomainValidationError):
        calculate_power_metrics(
            CalculationInput(it_equipment_power=100, cooling_power=0, total_facility_power=0)
        )
    with pytest.raises(DomainValidationError):
        calculate_power_metrics(
            CalculationInput(
                it_equipment_power=100, cooling_power=0, total_facility_power=100, unit="BTU"
            )
        )
