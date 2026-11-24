"""Core mathematical calculations for data centre power and efficiency metrics."""

from dataclasses import dataclass
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import math
from typing import Optional, Sequence

ALLOWED_POWER_UNITS = ("kW", "MW", "W")


@dataclass(frozen=True)
class EfficiencyClassification:
    """Documented efficiency tier derived from PUE."""

    tier: str
    status: str
    summary: str


@dataclass(frozen=True)
class CalculationInput:
    """Validated input parameters for a single calculation."""

    it_equipment_power: float
    cooling_power: float
    total_facility_power: float
    unit: str = "kW"
    configuration_name: Optional[str] = None
    servers_power: Optional[float] = None
    storage_power: Optional[float] = None
    networking_power: Optional[float] = None


@dataclass(frozen=True)
class CalculationResult:
    """Exact calculated metrics and explanations for a data centre configuration."""

    configuration_name: Optional[str]
    unit: str
    servers_power: Optional[float]
    storage_power: Optional[float]
    networking_power: Optional[float]
    it_equipment_power: float
    cooling_power: float
    other_facility_power: float
    total_facility_power: float
    pue: float
    dcie: float
    it_share_percent: float
    cooling_share_percent: float
    other_share_percent: float
    efficiency_tier: str
    efficiency_status: str
    pue_explanation: str
    dcie_explanation: str
    ideal_pue_note: str


@dataclass(frozen=True)
class ComparisonResult:
    """Aggregated comparison metrics across two or more configurations."""

    unit: str
    results: list[CalculationResult]
    best_configuration: str
    worst_configuration: str
    best_pue: float
    worst_pue: float
    best_dcie: float
    worst_dcie: float
    pue_spread: float
    dcie_spread: float
    equal_it_load: bool
    facility_power_difference: Optional[float]


def _to_decimal(value: float | int | str, field_name: str) -> Decimal:
    """Convert numeric input to a finite Decimal while rejecting booleans and NaN/Inf."""
    if isinstance(value, bool):
        raise ValueError(f"{field_name} must be a numeric value, not a boolean.")
    try:
        numeric = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{field_name} must be a valid number.") from exc
    if not math.isfinite(numeric):
        raise ValueError(f"{field_name} must be a finite number.")
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"{field_name} could not be parsed as a decimal.") from exc


def _round_decimal(value: Decimal, places: int) -> float:
    """Round Decimal cleanly and normalize -0.0 to 0.0."""
    quant = Decimal("1").scaleb(-places)
    rounded = float(value.quantize(quant, rounding=ROUND_HALF_UP))
    return 0.0 if rounded == 0.0 else rounded


def classify_efficiency(pue: float) -> EfficiencyClassification:
    """Classify infrastructure efficiency using clearly documented PUE thresholds."""
    if isinstance(pue, bool) or not math.isfinite(pue) or pue < 1.0:
        raise ValueError("PUE must be a finite number greater than or equal to 1.0.")

    if pue == 1.0:
        return EfficiencyClassification(
            tier="ideal",
            status="Theoretical Ideal",
            summary="100% of facility power reaches IT equipment with zero infrastructure overhead.",
        )
    if pue <= 1.20:
        return EfficiencyClassification(
            tier="very_efficient",
            status="Very Efficient",
            summary="Very low cooling and facility overhead relative to IT equipment power.",
        )
    if pue <= 1.50:
        return EfficiencyClassification(
            tier="efficient",
            status="Efficient",
            summary="Well-managed infrastructure with moderate non-IT overhead.",
        )
    if pue <= 2.00:
        return EfficiencyClassification(
            tier="moderate",
            status="Moderate",
            summary="Moderate infrastructure efficiency with noticeable room for overhead reduction.",
        )
    return EfficiencyClassification(
        tier="inefficient",
        status="Inefficient",
        summary="High infrastructure overhead: more than half of facility power is consumed outside IT equipment.",
    )


def resolve_it_equipment_power(
    *,
    it_equipment_power: Optional[float] = None,
    servers_power: Optional[float] = None,
    storage_power: Optional[float] = None,
    networking_power: Optional[float] = None,
) -> tuple[float, Optional[float], Optional[float], Optional[float]]:
    """Resolve IT equipment power either from subsystem inputs or direct total."""
    breakdown_values = (servers_power, storage_power, networking_power)
    has_breakdown = any(v is not None for v in breakdown_values)

    if not has_breakdown:
        if it_equipment_power is None:
            raise ValueError(
                "Provide either IT equipment power or server, storage, and networking power."
            )
        it_dec = _to_decimal(it_equipment_power, "IT equipment power")
        if it_dec <= Decimal("0"):
            raise ValueError("IT equipment power must be greater than zero.")
        return _round_decimal(it_dec, 4), None, None, None

    s_dec = _to_decimal(0.0 if servers_power is None else servers_power, "Servers power")
    st_dec = _to_decimal(0.0 if storage_power is None else storage_power, "Storage power")
    n_dec = _to_decimal(
        0.0 if networking_power is None else networking_power, "Networking power"
    )

    for label, dec in (
        ("Servers power", s_dec),
        ("Storage power", st_dec),
        ("Networking power", n_dec),
    ):
        if dec < Decimal("0"):
            raise ValueError(f"{label} cannot be negative.")

    breakdown_sum = s_dec + st_dec + n_dec
    if breakdown_sum <= Decimal("0"):
        raise ValueError(
            "Combined IT equipment power (servers + storage + networking) must be greater than zero."
        )

    if it_equipment_power is not None:
        direct_dec = _to_decimal(it_equipment_power, "IT equipment power")
        if abs(direct_dec - breakdown_sum) > Decimal("0.0001"):
            raise ValueError(
                "IT equipment power must equal the sum of servers, storage, and networking power."
            )

    return (
        _round_decimal(breakdown_sum, 4),
        _round_decimal(s_dec, 4),
        _round_decimal(st_dec, 4),
        _round_decimal(n_dec, 4),
    )


def calculate_power_metrics(data: CalculationInput) -> CalculationResult:
    """Compute PUE, DCiE, Other Facility Power, shares, and explanations."""
    if data.unit not in ALLOWED_POWER_UNITS:
        raise ValueError(
            f"Unsupported power unit '{data.unit}'. Allowed units: {', '.join(ALLOWED_POWER_UNITS)}."
        )

    it_val, srv_val, sto_val, net_val = resolve_it_equipment_power(
        it_equipment_power=data.it_equipment_power,
        servers_power=data.servers_power,
        storage_power=data.storage_power,
        networking_power=data.networking_power,
    )

    it_dec = _to_decimal(it_val, "IT equipment power")
    cool_dec = _to_decimal(data.cooling_power, "Cooling power")
    total_dec = _to_decimal(data.total_facility_power, "Total facility power")

    if it_dec <= Decimal("0"):
        raise ValueError("IT equipment power must be greater than zero.")
    if cool_dec < Decimal("0"):
        raise ValueError("Cooling power cannot be negative.")
    if total_dec <= Decimal("0"):
        raise ValueError("Total facility power must be greater than zero.")

    if total_dec < (it_dec + cool_dec):
        raise ValueError(
            f"Total facility power ({_round_decimal(total_dec, 4):g} {data.unit}) cannot be less than "
            f"IT equipment power plus cooling power ({_round_decimal(it_dec + cool_dec, 4):g} {data.unit})."
        )

    other_dec = total_dec - it_dec - cool_dec
    if other_dec < Decimal("0"):
        raise ValueError("Other facility power cannot be negative.")

    # Guard against division by zero even after validation
    if it_dec == Decimal("0") or total_dec == Decimal("0"):
        raise ValueError("Cannot calculate metrics when IT or total power is zero.")

    pue_dec = total_dec / it_dec
    dcie_dec = (it_dec / total_dec) * Decimal("100")

    it_share_dec = (it_dec / total_dec) * Decimal("100")
    cool_share_dec = (cool_dec / total_dec) * Decimal("100")
    other_share_dec = (other_dec / total_dec) * Decimal("100")

    pue = _round_decimal(pue_dec, 4)
    dcie = _round_decimal(dcie_dec, 2)
    other_power = _round_decimal(other_dec, 4)
    total_power = _round_decimal(total_dec, 4)
    cool_power = _round_decimal(cool_dec, 4)
    it_power = _round_decimal(it_dec, 4)

    classification = classify_efficiency(pue)
    overhead_per_it = _round_decimal(pue_dec - Decimal("1"), 2)

    pue_explanation = (
        f"A PUE of {pue:.2f} means the facility draws {pue:.2f} {data.unit} of total power "
        f"for every 1.00 {data.unit} delivered to IT equipment "
        f"({overhead_per_it:.2f} {data.unit} per {data.unit} of IT load goes to cooling and other overhead). "
        f"Status: {classification.status} — {classification.summary}"
    )
    dcie_explanation = (
        f"A DCiE of {dcie:.1f}% means {dcie:.1f}% of total facility power directly drives IT equipment "
        f"({it_power:g} {data.unit} out of {total_power:g} {data.unit}). "
        f"Higher DCiE percentages represent greater infrastructure efficiency."
    )
    ideal_pue_note = (
        "A theoretical PUE of 1.00 (100.0% DCiE) represents the ideal benchmark where 100% of "
        "facility electricity powers IT equipment with zero cooling or facility overhead."
    )

    clean_name = data.configuration_name.strip() if data.configuration_name else None

    return CalculationResult(
        configuration_name=clean_name or None,
        unit=data.unit,
        servers_power=srv_val,
        storage_power=sto_val,
        networking_power=net_val,
        it_equipment_power=it_power,
        cooling_power=cool_power,
        other_facility_power=other_power,
        total_facility_power=total_power,
        pue=pue,
        dcie=dcie,
        it_share_percent=_round_decimal(it_share_dec, 2),
        cooling_share_percent=_round_decimal(cool_share_dec, 2),
        other_share_percent=_round_decimal(other_share_dec, 2),
        efficiency_tier=classification.tier,
        efficiency_status=classification.status,
        pue_explanation=pue_explanation,
        dcie_explanation=dcie_explanation,
        ideal_pue_note=ideal_pue_note,
    )


def compare_configurations(inputs: Sequence[CalculationInput]) -> ComparisonResult:
    """Compare two or more validated configurations using a consistent power unit."""
    if len(inputs) < 2:
        raise ValueError("At least two configurations are required for comparison.")

    units = {item.unit for item in inputs}
    if len(units) != 1:
        raise ValueError("All configurations being compared must use the same power unit.")

    unit = inputs[0].unit
    results = [calculate_power_metrics(item) for item in inputs]

    for idx, result in enumerate(results, start=1):
        if not result.configuration_name:
            raise ValueError(f"Configuration #{idx} must include a non-empty name.")

    best = min(results, key=lambda r: (r.pue, r.total_facility_power))
    worst = max(results, key=lambda r: (r.pue, r.total_facility_power))

    pue_spread = _round_decimal(Decimal(str(worst.pue)) - Decimal(str(best.pue)), 4)
    dcie_spread = _round_decimal(Decimal(str(best.dcie)) - Decimal(str(worst.dcie)), 2)

    it_loads = {r.it_equipment_power for r in results}
    equal_it_load = len(it_loads) == 1
    facility_power_difference: Optional[float] = None
    if equal_it_load:
        facility_power_difference = _round_decimal(
            Decimal(str(worst.total_facility_power)) - Decimal(str(best.total_facility_power)),
            4,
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
    )
