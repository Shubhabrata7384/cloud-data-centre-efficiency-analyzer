"""Unit tests for core PUE, DCiE, other facility power, comparison, and recommendations."""

from decimal import Decimal

from app.core.calculations import (
    CalculationInput,
    calculate_power_metrics,
    classify_efficiency,
)
from app.core.comparison import compare_configurations
from app.services.recommendations import (
    generate_comparison_recommendations,
    generate_recommendations,
)


def test_reference_example_exact_metrics() -> None:
    """Verify exact metrics from the project specification example (500 / 200 / 800 kW)."""
    result = calculate_power_metrics(
        CalculationInput(
            it_equipment_power=500,
            cooling_power=200,
            total_facility_power=800,
            unit="kW",
        )
    )

    assert result.it_equipment_power == Decimal("500")
    assert result.cooling_power == Decimal("200")
    assert result.total_facility_power == Decimal("800")
    assert result.other_facility_power == Decimal("100")
    assert result.pue == Decimal("1.60")
    assert result.dcie == Decimal("62.5")
    assert result.it_share_percent == Decimal("62.5")
    assert result.cooling_share_percent == Decimal("25.0")
    assert result.other_share_percent == Decimal("12.5")
    assert result.efficiency_tier == "moderate"
    assert result.efficiency_status == "Moderate"
    assert "1.00" in result.ideal_pue_note


def test_it_subsystem_breakdown_summation() -> None:
    """Servers + storage + networking should sum cleanly to IT equipment power."""
    result = calculate_power_metrics(
        CalculationInput(
            servers_power=350,
            storage_power=100,
            networking_power=50,
            it_equipment_power=500,
            cooling_power=200,
            total_facility_power=800,
        )
    )

    assert result.it_equipment_power == Decimal("500")
    assert result.servers_power == Decimal("350")
    assert result.storage_power == Decimal("100")
    assert result.networking_power == Decimal("50")
    assert result.pue == Decimal("1.60")
    assert result.dcie == Decimal("62.5")


def test_theoretical_ideal_pue_and_zero_cooling() -> None:
    """PUE == 1.00 and DCiE == 100.0% when total equals IT power and cooling is 0."""
    result = calculate_power_metrics(
        CalculationInput(
            it_equipment_power=400,
            cooling_power=0,
            total_facility_power=400,
        )
    )

    assert result.other_facility_power == 0.0
    assert result.pue == 1.0
    assert result.dcie == 100.0
    assert result.efficiency_tier == "ideal"
    assert result.efficiency_status == "Theoretical Ideal"


def test_decimal_precision_avoids_negative_other_power() -> None:
    """Decimal math must avoid IEEE-754 negative drift on 0.3 - 0.1 - 0.2."""
    result = calculate_power_metrics(
        CalculationInput(
            it_equipment_power=0.1,
            cooling_power=0.2,
            total_facility_power=0.3,
            unit="MW",
        )
    )

    assert result.other_facility_power == Decimal("0")
    assert result.pue == Decimal("3.0000")
    assert result.dcie == Decimal("33.33")


def test_efficiency_thresholds_boundaries() -> None:
    """Check documented PUE tier thresholds including near-ideal distinction."""
    assert classify_efficiency(1.0).tier == "ideal"
    assert classify_efficiency(1.002).tier == "very_efficient"
    assert classify_efficiency(1.20).tier == "very_efficient"
    assert classify_efficiency(1.2001).tier == "efficient"
    assert classify_efficiency(1.50).tier == "efficient"
    assert classify_efficiency(1.5001).tier == "moderate"
    assert classify_efficiency(2.00).tier == "moderate"
    assert classify_efficiency(2.0001).tier == "inefficient"


def test_compare_multiple_configurations_same_it_load() -> None:
    """Verify multi-configuration comparison picks best/worst and quantifies savings."""
    configs = [
        CalculationInput(
            configuration_name="Traditional Data Centre",
            it_equipment_power=500,
            cooling_power=250,
            total_facility_power=900,
        ),
        CalculationInput(
            configuration_name="Improved Cooling System",
            it_equipment_power=500,
            cooling_power=150,
            total_facility_power=750,
        ),
        CalculationInput(
            configuration_name="Optimized Infrastructure",
            it_equipment_power=500,
            cooling_power=80,
            total_facility_power=625,
        ),
    ]

    comparison = compare_configurations(configs)

    assert comparison.best_configuration == "Optimized Infrastructure"
    assert comparison.worst_configuration == "Traditional Data Centre"
    assert comparison.best_pue == Decimal("1.25")
    assert comparison.worst_pue == Decimal("1.8")
    assert comparison.best_dcie == Decimal("80.0")
    assert comparison.worst_dcie == Decimal("55.56")
    assert comparison.pue_spread == Decimal("0.55")
    assert comparison.dcie_spread == Decimal("24.44")
    assert comparison.equal_it_load is True
    assert comparison.facility_power_difference == Decimal("275.0")

    comp_recs = generate_comparison_recommendations(comparison)
    assert any("Optimized Infrastructure" in rec.title for rec in comp_recs)


def test_compare_configurations_different_it_loads() -> None:
    """When IT loads differ, do not fabricate raw facility kW savings."""
    comparison = compare_configurations(
        [
            CalculationInput(
                configuration_name="Small Facility",
                it_equipment_power=200,
                cooling_power=100,
                total_facility_power=400,
            ),
            CalculationInput(
                configuration_name="Large Efficient Facility",
                it_equipment_power=1000,
                cooling_power=150,
                total_facility_power=1250,
            ),
        ]
    )

    assert comparison.best_configuration == "Large Efficient Facility"
    assert comparison.equal_it_load is False
    assert comparison.facility_power_difference is None


def test_recommendations_reflect_actual_inputs() -> None:
    """Verify rule-based recommendations trigger on high cooling and high other overhead."""
    result = calculate_power_metrics(
        CalculationInput(
            servers_power=250,
            storage_power=100,
            networking_power=50,
            it_equipment_power=400,
            cooling_power=350,
            total_facility_power=1000,
        )
    )

    recs = generate_recommendations(result)
    categories = {r.category for r in recs}

    assert "efficiency" in categories
    assert "cooling" in categories
    assert "overhead" in categories
    assert "it_load" in categories
    assert any("Servers" in r.message for r in recs if r.category == "it_load")
    assert any("35%" in r.message or "35.0%" in r.message for r in recs if r.category == "cooling")
