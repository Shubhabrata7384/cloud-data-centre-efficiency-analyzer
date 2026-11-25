"""Core pure-Python calculation domain modules."""

from app.core.calculations import (
    CalculationInput,
    CalculationResult,
    EfficiencyClassification,
    calculate_power_metrics,
    classify_efficiency,
    resolve_it_equipment_power,
)
from app.core.comparison import ComparisonResult, compare_configurations
from app.core.exceptions import CalculationRangeError, DomainValidationError
from app.core.numeric import (
    IT_BREAKDOWN_TOLERANCE,
    PERCENT_DECIMAL_PLACES,
    POWER_DECIMAL_PLACES,
    PUE_DECIMAL_PLACES,
    allocate_percentage_shares,
    decimal_context,
    format_pue_for_display,
    quantize_decimal,
    round_percentage,
    round_power,
    round_pue,
    to_decimal,
)
from app.core.recommendations import (
    Recommendation,
    generate_comparison_recommendations,
    generate_recommendations,
)
from app.core.units import (
    ALLOWED_POWER_UNITS,
    UNIT_MAX_POWER,
    PowerUnit,
    get_max_power,
    validate_power_bound,
    validate_unit,
)

__all__ = [
    "ALLOWED_POWER_UNITS",
    "IT_BREAKDOWN_TOLERANCE",
    "PERCENT_DECIMAL_PLACES",
    "POWER_DECIMAL_PLACES",
    "PUE_DECIMAL_PLACES",
    "UNIT_MAX_POWER",
    "CalculationInput",
    "CalculationRangeError",
    "CalculationResult",
    "ComparisonResult",
    "DomainValidationError",
    "EfficiencyClassification",
    "PowerUnit",
    "Recommendation",
    "allocate_percentage_shares",
    "calculate_power_metrics",
    "classify_efficiency",
    "compare_configurations",
    "decimal_context",
    "format_pue_for_display",
    "generate_comparison_recommendations",
    "generate_recommendations",
    "get_max_power",
    "quantize_decimal",
    "resolve_it_equipment_power",
    "round_percentage",
    "round_power",
    "round_pue",
    "to_decimal",
    "validate_power_bound",
    "validate_unit",
]
