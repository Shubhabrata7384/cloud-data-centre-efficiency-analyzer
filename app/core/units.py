"""Power unit definitions and physical upper bounds."""

from decimal import Decimal
from typing import Literal

from app.core.exceptions import CalculationRangeError, DomainValidationError

PowerUnit = Literal["kW", "MW", "W"]

ALLOWED_POWER_UNITS: tuple[PowerUnit, ...] = ("kW", "MW", "W")

# Physical ceiling equivalent to 1 Terawatt (1e12 W) per facility input.
UNIT_MAX_POWER: dict[PowerUnit, Decimal] = {
    "W": Decimal("1000000000000"),
    "kW": Decimal("1000000000"),
    "MW": Decimal("1000000"),
}


def validate_unit(unit: str) -> PowerUnit:
    """Validate that a power unit string is one of the supported units."""
    if unit == "kW":
        return "kW"
    if unit == "MW":
        return "MW"
    if unit == "W":
        return "W"
    raise DomainValidationError(
        f"Unsupported power unit '{unit}'. Allowed units: {', '.join(ALLOWED_POWER_UNITS)}.",
        field="unit",
    )


def get_max_power(unit: PowerUnit) -> Decimal:
    """Return the physical upper bound for the given unit."""
    return UNIT_MAX_POWER[unit]


def validate_power_bound(
    value: Decimal,
    unit: PowerUnit,
    *,
    field_label: str,
    field: str | None = None,
) -> Decimal:
    """Ensure a Decimal power value does not exceed the 1 TW physical ceiling."""
    max_power = get_max_power(unit)
    if value > max_power:
        raise CalculationRangeError(
            f"{field_label} ({value} {unit}) exceeds the maximum supported physical limit "
            f"of {max_power:f} {unit}.",
            field=field,
        )
    return value
