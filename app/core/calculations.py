"""Core mathematical calculations for data centre power and efficiency metrics."""

from dataclasses import dataclass
from decimal import Decimal

from app.core.exceptions import DomainValidationError
from app.core.numeric import (
    IT_BREAKDOWN_TOLERANCE,
    allocate_percentage_shares,
    decimal_context,
    format_pue_for_display,
    round_percentage,
    round_power,
    round_pue,
    to_decimal,
)
from app.core.units import PowerUnit, validate_power_bound, validate_unit


@dataclass(frozen=True)
class EfficiencyClassification:
    """Documented efficiency tier derived from unrounded PUE."""

    tier: str
    status: str
    summary: str


@dataclass(frozen=True)
class CalculationInput:
    """Validated Decimal input parameters for a single efficiency calculation."""

    it_equipment_power: Decimal | int | float | str | None = None
    cooling_power: Decimal | int | float | str = Decimal("0")
    total_facility_power: Decimal | int | float | str = Decimal("0")
    unit: PowerUnit | str = "kW"
    configuration_name: str | None = None
    servers_power: Decimal | int | float | str | None = None
    storage_power: Decimal | int | float | str | None = None
    networking_power: Decimal | int | float | str | None = None

    def __post_init__(self) -> None:
        if self.it_equipment_power is not None:
            object.__setattr__(
                self,
                "it_equipment_power",
                to_decimal(
                    self.it_equipment_power,
                    "IT equipment power",
                    field="it_equipment_power",
                ),
            )
        object.__setattr__(
            self,
            "cooling_power",
            to_decimal(self.cooling_power, "Cooling power", field="cooling_power"),
        )
        object.__setattr__(
            self,
            "total_facility_power",
            to_decimal(
                self.total_facility_power,
                "Total facility power",
                field="total_facility_power",
            ),
        )
        if self.servers_power is not None:
            object.__setattr__(
                self,
                "servers_power",
                to_decimal(self.servers_power, "Servers power", field="servers_power"),
            )
        if self.storage_power is not None:
            object.__setattr__(
                self,
                "storage_power",
                to_decimal(self.storage_power, "Storage power", field="storage_power"),
            )
        if self.networking_power is not None:
            object.__setattr__(
                self,
                "networking_power",
                to_decimal(self.networking_power, "Networking power", field="networking_power"),
            )


@dataclass(frozen=True)
class CalculationResult:
    """Exact Decimal calculated metrics and explanations for a data centre configuration."""

    configuration_name: str | None
    unit: PowerUnit
    servers_power: Decimal | None
    storage_power: Decimal | None
    networking_power: Decimal | None
    it_equipment_power: Decimal
    cooling_power: Decimal
    other_facility_power: Decimal
    total_facility_power: Decimal
    pue: Decimal
    dcie: Decimal
    it_share_percent: Decimal
    cooling_share_percent: Decimal
    other_share_percent: Decimal
    efficiency_tier: str
    efficiency_status: str
    pue_explanation: str
    dcie_explanation: str
    ideal_pue_note: str
    raw_pue: Decimal = Decimal("1")


def classify_efficiency(pue: Decimal | float | int | str) -> EfficiencyClassification:
    """Classify infrastructure efficiency using exact unrounded PUE thresholds."""
    pue_dec = to_decimal(pue, "PUE", field="pue")
    if pue_dec < Decimal("1"):
        raise DomainValidationError(
            "PUE must be a finite number greater than or equal to 1.0.",
            field="pue",
        )

    if pue_dec == Decimal("1"):
        return EfficiencyClassification(
            tier="ideal",
            status="Theoretical Ideal",
            summary="100% of facility power reaches IT equipment with zero infrastructure overhead.",
        )
    if pue_dec <= Decimal("1.20"):
        return EfficiencyClassification(
            tier="very_efficient",
            status="Very Efficient",
            summary="Very low cooling and facility overhead relative to IT equipment power.",
        )
    if pue_dec <= Decimal("1.50"):
        return EfficiencyClassification(
            tier="efficient",
            status="Efficient",
            summary="Well-managed infrastructure with moderate non-IT overhead.",
        )
    if pue_dec <= Decimal("2.00"):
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
    it_equipment_power: Decimal | float | int | str | None = None,
    servers_power: Decimal | float | int | str | None = None,
    storage_power: Decimal | float | int | str | None = None,
    networking_power: Decimal | float | int | str | None = None,
    unit: PowerUnit = "kW",
) -> tuple[Decimal, Decimal | None, Decimal | None, Decimal | None]:
    """Resolve exact unrounded IT equipment power while preserving omitted subsystems as None."""
    has_breakdown = any(v is not None for v in (servers_power, storage_power, networking_power))

    if not has_breakdown:
        if it_equipment_power is None:
            raise DomainValidationError(
                "Provide either IT equipment power or server, storage, and networking power.",
                field="it_equipment_power",
            )
        it_dec = to_decimal(it_equipment_power, "IT equipment power", field="it_equipment_power")
        if it_dec <= Decimal("0"):
            raise DomainValidationError(
                "IT equipment power must be greater than zero.",
                field="it_equipment_power",
            )
        validate_power_bound(
            it_dec, unit, field_label="IT equipment power", field="it_equipment_power"
        )
        return it_dec, None, None, None

    s_dec = (
        to_decimal(servers_power, "Servers power", field="servers_power")
        if servers_power is not None
        else None
    )
    st_dec = (
        to_decimal(storage_power, "Storage power", field="storage_power")
        if storage_power is not None
        else None
    )
    n_dec = (
        to_decimal(networking_power, "Networking power", field="networking_power")
        if networking_power is not None
        else None
    )

    for label, field_key, dec in (
        ("Servers power", "servers_power", s_dec),
        ("Storage power", "storage_power", st_dec),
        ("Networking power", "networking_power", n_dec),
    ):
        if dec is not None:
            if dec < Decimal("0"):
                raise DomainValidationError(f"{label} cannot be negative.", field=field_key)
            validate_power_bound(dec, unit, field_label=label, field=field_key)

    with decimal_context():
        breakdown_sum = sum(
            (dec for dec in (s_dec, st_dec, n_dec) if dec is not None),
            Decimal("0"),
        )
        if breakdown_sum <= Decimal("0"):
            raise DomainValidationError(
                "Combined IT equipment power (servers + storage + networking) must be greater than zero.",
                field="it_equipment_power",
            )
        validate_power_bound(
            breakdown_sum,
            unit,
            field_label="Combined IT equipment power",
            field="it_equipment_power",
        )

        if it_equipment_power is not None:
            direct_dec = to_decimal(
                it_equipment_power,
                "IT equipment power",
                field="it_equipment_power",
            )
            validate_power_bound(
                direct_dec,
                unit,
                field_label="IT equipment power",
                field="it_equipment_power",
            )
            if abs(direct_dec - breakdown_sum) > IT_BREAKDOWN_TOLERANCE:
                raise DomainValidationError(
                    "IT equipment power must equal the sum of servers, storage, and networking power.",
                    field="it_equipment_power",
                )

    return breakdown_sum, s_dec, st_dec, n_dec


def _format_power_text(value: Decimal) -> str:
    """Format Decimal power values concisely without scientific notation."""
    text = format(value, "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text


def calculate_power_metrics(data: CalculationInput) -> CalculationResult:
    """Compute PUE, DCiE, Other Facility Power, shares, and explanations in Decimal."""
    unit = validate_unit(data.unit)

    it_dec, srv_dec, sto_dec, net_dec = resolve_it_equipment_power(
        it_equipment_power=data.it_equipment_power,
        servers_power=data.servers_power,
        storage_power=data.storage_power,
        networking_power=data.networking_power,
        unit=unit,
    )

    cool_dec = to_decimal(data.cooling_power, "Cooling power", field="cooling_power")
    total_dec = to_decimal(
        data.total_facility_power,
        "Total facility power",
        field="total_facility_power",
    )

    if it_dec <= Decimal("0"):
        raise DomainValidationError(
            "IT equipment power must be greater than zero.",
            field="it_equipment_power",
        )
    if cool_dec < Decimal("0"):
        raise DomainValidationError(
            "Cooling power cannot be negative.",
            field="cooling_power",
        )
    if total_dec <= Decimal("0"):
        raise DomainValidationError(
            "Total facility power must be greater than zero.",
            field="total_facility_power",
        )

    validate_power_bound(cool_dec, unit, field_label="Cooling power", field="cooling_power")
    validate_power_bound(
        total_dec,
        unit,
        field_label="Total facility power",
        field="total_facility_power",
    )

    with decimal_context():
        it_plus_cooling = it_dec + cool_dec
        if total_dec < it_plus_cooling:
            raise DomainValidationError(
                f"Total facility power ({_format_power_text(total_dec)} {unit}) cannot be less than "
                f"IT equipment power plus cooling power ({_format_power_text(it_plus_cooling)} {unit}).",
                field="total_facility_power",
            )

        other_dec = total_dec - it_dec - cool_dec
        if other_dec < Decimal("0"):
            raise DomainValidationError(
                "Other facility power cannot be negative.",
                field="total_facility_power",
            )

        if it_dec == Decimal("0") or total_dec == Decimal("0"):
            raise DomainValidationError("Cannot calculate metrics when IT or total power is zero.")

        pue_dec = total_dec / it_dec
        dcie_dec = (it_dec / total_dec) * Decimal("100")

    classification = classify_efficiency(pue_dec)

    it_share_pct, cool_share_pct, other_share_pct = allocate_percentage_shares(
        [it_dec, cool_dec, other_dec],
        total_dec,
    )

    pue = round_pue(pue_dec)
    dcie = round_percentage(dcie_dec)
    other_power = round_power(other_dec)
    total_power = round_power(total_dec)
    cool_power = round_power(cool_dec)
    it_power = round_power(it_dec)
    srv_out = round_power(srv_dec) if srv_dec is not None else None
    sto_out = round_power(sto_dec) if sto_dec is not None else None
    net_out = round_power(net_dec) if net_dec is not None else None

    pue_display, overhead_display = format_pue_for_display(pue_dec)
    pue_explanation = (
        f"A PUE of {pue_display} means the facility draws {pue_display} {unit} of total power "
        f"for every 1.00 {unit} delivered to IT equipment "
        f"({overhead_display} {unit} per {unit} of IT load goes to cooling and other overhead). "
        f"Status: {classification.status} — {classification.summary}"
    )
    dcie_explanation = (
        f"A DCiE of {dcie:.1f}% means {dcie:.1f}% of total facility power directly drives IT equipment "
        f"({_format_power_text(it_power)} {unit} out of {_format_power_text(total_power)} {unit}). "
        f"Higher DCiE percentages represent greater infrastructure efficiency."
    )
    ideal_pue_note = (
        "A theoretical PUE of 1.00 (100.0% DCiE) represents the ideal benchmark where 100% of "
        "facility electricity powers IT equipment with zero cooling or facility overhead."
    )

    clean_name = data.configuration_name.strip() if data.configuration_name else None

    return CalculationResult(
        configuration_name=clean_name or None,
        unit=unit,
        servers_power=srv_out,
        storage_power=sto_out,
        networking_power=net_out,
        it_equipment_power=it_power,
        cooling_power=cool_power,
        other_facility_power=other_power,
        total_facility_power=total_power,
        pue=pue,
        dcie=dcie,
        it_share_percent=it_share_pct,
        cooling_share_percent=cool_share_pct,
        other_share_percent=other_share_pct,
        efficiency_tier=classification.tier,
        efficiency_status=classification.status,
        pue_explanation=pue_explanation,
        dcie_explanation=dcie_explanation,
        ideal_pue_note=ideal_pue_note,
        raw_pue=pue_dec,
    )
