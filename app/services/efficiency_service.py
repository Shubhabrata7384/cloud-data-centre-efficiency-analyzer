"""Application service coordinating efficiency calculations, comparisons, and advice."""

from collections.abc import Sequence
from dataclasses import dataclass

from app.core.calculations import (
    CalculationInput,
    CalculationResult,
    calculate_power_metrics,
)
from app.core.comparison import ComparisonResult, compare_configurations
from app.core.recommendations import (
    Recommendation,
    generate_comparison_recommendations,
    generate_recommendations,
)


@dataclass(frozen=True)
class EvaluatedConfiguration:
    """Calculated configuration paired with deterministic recommendations."""

    result: CalculationResult
    recommendations: list[Recommendation]


@dataclass(frozen=True)
class EvaluatedComparison:
    """Comparison outcome paired with single and comparative recommendations."""

    comparison: ComparisonResult
    item_recommendations: list[list[Recommendation]]
    comparison_recommendations: list[Recommendation]


def evaluate_single_configuration(calc_input: CalculationInput) -> EvaluatedConfiguration:
    """Execute single-configuration metrics calculation and generate recommendations."""
    result = calculate_power_metrics(calc_input)
    recommendations = generate_recommendations(result)
    return EvaluatedConfiguration(result=result, recommendations=recommendations)


def evaluate_configuration_comparison(
    inputs: Sequence[CalculationInput],
) -> EvaluatedComparison:
    """Execute multi-configuration comparison and generate all recommendation sets."""
    comparison = compare_configurations(inputs)
    item_recs = [generate_recommendations(item) for item in comparison.results]
    comp_recs = generate_comparison_recommendations(comparison)
    return EvaluatedComparison(
        comparison=comparison,
        item_recommendations=item_recs,
        comparison_recommendations=comp_recs,
    )
