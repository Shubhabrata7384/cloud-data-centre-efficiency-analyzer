"""Rule-based efficiency recommendations grounded strictly in measured inputs and outputs."""

from dataclasses import dataclass

from app.core.calculations import CalculationResult, ComparisonResult


@dataclass(frozen=True)
class Recommendation:
    """Single actionable recommendation item returned by the API."""

    category: str
    severity: str
    title: str
    message: str


def generate_recommendations(result: CalculationResult) -> list[Recommendation]:
    """Generate recommendations for a single data centre configuration."""
    recommendations: list[Recommendation] = []
    unit = result.unit

    # 1. Overall PUE / DCiE threshold guidance
    if result.efficiency_tier == "inefficient":
        recommendations.append(
            Recommendation(
                category="efficiency",
                severity="critical",
                title="High Infrastructure Power Overhead",
                message=(
                    f"Calculated PUE is {result.pue:.2f} (DCiE {result.dcie:.1f}%), which exceeds 2.00. "
                    f"More than half of total facility power ({result.total_facility_power:g} {unit}) is consumed "
                    f"outside IT equipment ({result.it_equipment_power:g} {unit}); prioritize reducing non-IT losses."
                ),
            )
        )
    elif result.efficiency_tier == "moderate":
        recommendations.append(
            Recommendation(
                category="efficiency",
                severity="warning",
                title="Moderate Infrastructure Efficiency",
                message=(
                    f"Calculated PUE is {result.pue:.2f} (DCiE {result.dcie:.1f}%). "
                    f"Reducing cooling ({result.cooling_power:g} {unit}) or other facility power "
                    f"({result.other_facility_power:g} {unit}) can move PUE below 1.50 toward higher efficiency."
                ),
            )
        )
    elif result.efficiency_tier in {"efficient", "very_efficient", "ideal"}:
        recommendations.append(
            Recommendation(
                category="efficiency",
                severity="success",
                title=f"{result.efficiency_status} Performance",
                message=(
                    f"Calculated PUE is {result.pue:.2f} (DCiE {result.dcie:.1f}%), indicating "
                    f"{result.it_share_percent:.1f}% of total facility power reaches IT equipment."
                ),
            )
        )

    # 2. Cooling consumption analysis
    if result.cooling_share_percent >= 30.0:
        recommendations.append(
            Recommendation(
                category="cooling",
                severity="warning",
                title="Prioritize Cooling Optimization",
                message=(
                    f"Cooling consumes {result.cooling_power:g} {unit} "
                    f"({result.cooling_share_percent:.1f}% of total facility power). "
                    "Investigating cooling optimization opportunities offers the largest direct reduction in PUE."
                ),
            )
        )
    elif result.cooling_share_percent >= 20.0:
        recommendations.append(
            Recommendation(
                category="cooling",
                severity="info",
                title="Evaluate Cooling Efficiency",
                message=(
                    f"Cooling accounts for {result.cooling_power:g} {unit} "
                    f"({result.cooling_share_percent:.1f}% of total facility power). "
                    "Testing a reduced-cooling configuration can show how much PUE improvement is achievable."
                ),
            )
        )
    elif result.cooling_power == 0.0:
        recommendations.append(
            Recommendation(
                category="cooling",
                severity="info",
                title="Zero Cooling Power Entered",
                message=(
                    "Cooling power is recorded as 0. Confirm whether cooling consumption is omitted "
                    "or externally metered so PUE comparisons stay consistent."
                ),
            )
        )

    # 3. Other non-IT facility overhead analysis
    if result.other_share_percent >= 15.0:
        recommendations.append(
            Recommendation(
                category="overhead",
                severity="warning",
                title="Investigate Non-IT Facility Overhead",
                message=(
                    f"Other facility power is {result.other_facility_power:g} {unit} "
                    f"({result.other_share_percent:.1f}% of total facility power). "
                    "Investigate non-IT loads and conversion/distribution losses included in total facility power."
                ),
            )
        )
    elif result.other_share_percent >= 10.0:
        recommendations.append(
            Recommendation(
                category="overhead",
                severity="info",
                title="Monitor Remaining Facility Power",
                message=(
                    f"Other facility power stands at {result.other_facility_power:g} {unit} "
                    f"({result.other_share_percent:.1f}% of total facility power). Track this overhead alongside cooling."
                ),
            )
        )

    # 4. IT component breakdown observation (only when breakdown values were provided)
    if (
        result.servers_power is not None
        and result.storage_power is not None
        and result.networking_power is not None
    ):
        components = [
            ("Servers", result.servers_power),
            ("Storage systems", result.storage_power),
            ("Networking equipment", result.networking_power),
        ]
        dominant_name, dominant_val = max(components, key=lambda item: item[1])
        dominant_pct = (dominant_val / result.it_equipment_power) * 100.0
        recommendations.append(
            Recommendation(
                category="it_load",
                severity="info",
                title="Primary IT Power Consumer",
                message=(
                    f"{dominant_name} represent the largest share of IT equipment power at "
                    f"{dominant_val:g} {unit} ({dominant_pct:.1f}% of {result.it_equipment_power:g} {unit} IT load)."
                ),
            )
        )

    # 5. Encourage scenario comparison
    recommendations.append(
        Recommendation(
            category="comparison",
            severity="info",
            title="Compare Alternative Configurations",
            message=(
                "Add this setup to the Configuration Comparison panel alongside alternative cooling or "
                "overhead targets to quantify PUE and DCiE gains."
            ),
        )
    )

    return recommendations


def generate_comparison_recommendations(comparison: ComparisonResult) -> list[Recommendation]:
    """Generate comparative recommendations across multiple analyzed configurations."""
    recommendations: list[Recommendation] = []
    unit = comparison.unit

    best = min(comparison.results, key=lambda r: (r.pue, r.total_facility_power))
    worst = max(comparison.results, key=lambda r: (r.pue, r.total_facility_power))

    if comparison.pue_spread == 0.0:
        recommendations.append(
            Recommendation(
                category="comparison",
                severity="info",
                title="Equivalent Efficiency Across Configurations",
                message=(
                    f"All compared configurations share the same PUE ({comparison.best_pue:.2f}) and "
                    f"DCiE ({comparison.best_dcie:.1f}%). Vary cooling or other facility overhead to evaluate improvements."
                ),
            )
        )
    else:
        savings_note = ""
        if comparison.equal_it_load and comparison.facility_power_difference is not None:
            savings_note = (
                f" At an identical IT load of {best.it_equipment_power:g} {unit}, moving from "
                f"'{worst.configuration_name}' to '{best.configuration_name}' saves "
                f"{comparison.facility_power_difference:g} {unit} of total facility power."
            )

        recommendations.append(
            Recommendation(
                category="comparison",
                severity="success",
                title=f"Most Efficient: {best.configuration_name}",
                message=(
                    f"'{best.configuration_name}' achieves the lowest PUE ({best.pue:.2f}) and highest "
                    f"DCiE ({best.dcie:.1f}%), outperforming '{worst.configuration_name}' "
                    f"(PUE {worst.pue:.2f}, DCiE {worst.dcie:.1f}%) by {comparison.pue_spread:.2f} PUE points "
                    f"(+{comparison.dcie_spread:.1f}% DCiE).{savings_note}"
                ),
            )
        )

    highest_cooling = max(comparison.results, key=lambda r: r.cooling_share_percent)
    if highest_cooling.cooling_share_percent >= 25.0:
        recommendations.append(
            Recommendation(
                category="cooling",
                severity="warning",
                title=f"Highest Cooling Share in '{highest_cooling.configuration_name}'",
                message=(
                    f"'{highest_cooling.configuration_name}' allocates {highest_cooling.cooling_share_percent:.1f}% "
                    f"({highest_cooling.cooling_power:g} {unit}) of total facility power to cooling. "
                    "Focusing cooling optimization on this configuration offers substantial efficiency improvement."
                ),
            )
        )

    highest_other = max(comparison.results, key=lambda r: r.other_share_percent)
    if highest_other.other_share_percent >= 15.0:
        recommendations.append(
            Recommendation(
                category="overhead",
                severity="warning",
                title=f"Elevated Non-IT Overhead in '{highest_other.configuration_name}'",
                message=(
                    f"'{highest_other.configuration_name}' has {highest_other.other_facility_power:g} {unit} "
                    f"({highest_other.other_share_percent:.1f}%) in other facility power. Investigate non-IT losses "
                    "in that configuration."
                ),
            )
        )

    return recommendations
