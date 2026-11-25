"""Multi-configuration comparison logic using exact Decimal precision."""

from collections.abc import Sequence
from dataclasses import dataclass
from decimal import Decimal

from app.core.calculations import (
    CalculationInput,
    CalculationResult,
    calculate_power_metrics,
)
from app.core.exceptions import DomainValidationError
from app.core.numeric import decimal_context, round_percentage, round_power, round_pue
from app.core.units import PowerUnit, validate_unit


@dataclass(frozen=True)
class ComparisonResult:
    """Aggregated comparison metrics across two or more configurations."""

    unit: PowerUnit
    results: list[CalculationResult]
    best_configuration: str
    worst_configuration: str
    best_pue: Decimal
    worst_pue: Decimal
    best_dcie: Decimal
    worst_dcie: Decimal
    pue_spread: Decimal
    dcie_spread: Decimal
    equal_it_load: bool
    facility_power_difference: Decimal | None
    is_tie: bool
    best_result: CalculationResult
    worst_result: CalculationResult


def compare_configurations(inputs: Sequence[CalculationInput]) -> ComparisonResult:
    """Compare two or more named configurations using a consistent power unit."""
    if len(inputs) < 2:
        raise DomainValidationError(
            "At least two configurations are required for comparison.",
            field="configurations",
        )

    units = {validate_unit(item.unit) for item in inputs}
    if len(units) != 1:
        raise DomainValidationError(
            "All configurations being compared must use the same power unit.",
            field="configurations",
        )

    unit = validate_unit(inputs[0].unit)
    results = [calculate_power_metrics(item) for item in inputs]

    seen_names: set[str] = set()
    for idx, result in enumerate(results, start=1):
        if not result.configuration_name:
            raise DomainValidationError(
                f"Configuration #{idx} must include a non-empty name.",
                field="configurations",
            )
        name_key = result.configuration_name.casefold()
        if name_key in seen_names:
            raise DomainValidationError(
                f"Duplicate configuration name '{result.configuration_name}'. "
                "Use distinct names for each compared configuration.",
                field="configurations",
            )
        seen_names.add(name_key)

    best = min(results, key=lambda r: (r.raw_pue, r.total_facility_power))
    worst = max(results, key=lambda r: (r.raw_pue, r.total_facility_power))
    is_tie = best.raw_pue == worst.raw_pue

    with decimal_context():
        pue_spread = round_pue(worst.pue - best.pue)
        dcie_spread = round_percentage(best.dcie - worst.dcie)

        it_loads = {r.it_equipment_power for r in results}
        equal_it_load = len(it_loads) == 1
        facility_power_difference: Decimal | None = None
        if equal_it_load:
            facility_power_difference = round_power(
                worst.total_facility_power - best.total_facility_power
            )

    return ComparisonResult(
        unit=unit,
        results=results,
        best_configuration=best.configuration_name or "Best Configuration",
        worst_configuration=worst.configuration_name or "Worst Configuration",
        best_pue=best.pue,
        worst_pue=worst.pue,
        best_dcie=best.dcie,
        worst_dcie=worst.dcie,
        pue_spread=pue_spread,
        dcie_spread=dcie_spread,
        equal_it_load=equal_it_load,
        facility_power_difference=facility_power_difference,
        is_tie=is_tie,
        best_result=best,
        worst_result=worst,
    )
