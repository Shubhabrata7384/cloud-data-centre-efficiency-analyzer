"""Guarded high-precision Decimal arithmetic, rounding policy, and share allocation."""

import math
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from decimal import (
    ROUND_FLOOR,
    ROUND_HALF_UP,
    Context,
    Decimal,
    DivisionByZero,
    InvalidOperation,
    Overflow,
    localcontext,
)

from app.core.exceptions import CalculationRangeError, DomainValidationError

DECIMAL_PRECISION = 50
MAX_DECIMAL_EXPONENT = 100
POWER_DECIMAL_PLACES = 6
PUE_DECIMAL_PLACES = 4
PERCENT_DECIMAL_PLACES = 2
IT_BREAKDOWN_TOLERANCE = Decimal("0.0001")


@contextmanager
def decimal_context() -> Iterator[Context]:
    """Provide an isolated 50-digit Decimal context with explicit arithmetic traps."""
    with localcontext() as ctx:
        ctx.prec = DECIMAL_PRECISION
        ctx.rounding = ROUND_HALF_UP
        ctx.traps[InvalidOperation] = True
        ctx.traps[DivisionByZero] = True
        ctx.traps[Overflow] = True
        yield ctx


def to_decimal(
    value: object,
    field_name: str,
    *,
    field: str | None = None,
) -> Decimal:
    """Convert int, float, str, or Decimal into a finite Decimal without float round-trips."""
    if value is None:
        raise DomainValidationError(f"{field_name} is required.", field=field)
    if isinstance(value, bool):
        raise DomainValidationError(
            f"{field_name} must be a numeric value, not a boolean.",
            field=field,
        )

    if isinstance(value, Decimal):
        dec = value
    elif isinstance(value, int):
        dec = Decimal(value)
    elif isinstance(value, float):
        if not math.isfinite(value):
            raise DomainValidationError(
                f"{field_name} must be finite (NaN and Infinity are not allowed).",
                field=field,
            )
        dec = Decimal(str(value))
    elif isinstance(value, str):
        cleaned = value.strip()
        if not cleaned:
            raise DomainValidationError(f"{field_name} cannot be empty.", field=field)
        try:
            dec = Decimal(cleaned)
        except InvalidOperation as exc:
            raise DomainValidationError(
                f"{field_name} must be a valid finite number.",
                field=field,
            ) from exc
    else:
        raise DomainValidationError(
            f"{field_name} must be a valid finite number.",
            field=field,
        )

    if not dec.is_finite():
        raise DomainValidationError(
            f"{field_name} must be finite (NaN and Infinity are not allowed).",
            field=field,
        )

    if dec != Decimal("0") and abs(dec.adjusted()) > MAX_DECIMAL_EXPONENT:
        raise CalculationRangeError(
            f"{field_name} magnitude exceeds supported numeric bounds.",
            field=field,
        )

    return dec


def quantize_decimal(
    value: Decimal,
    places: int,
    *,
    field: str | None = None,
) -> Decimal:
    """Quantize a Decimal cleanly using ROUND_HALF_UP and normalize -0."""
    quant = Decimal("1").scaleb(-places)
    try:
        with decimal_context():
            rounded = value.quantize(quant, rounding=ROUND_HALF_UP)
    except (InvalidOperation, Overflow) as exc:
        raise CalculationRangeError(
            "Numeric value is outside the representable precision range.",
            field=field,
        ) from exc

    if rounded == Decimal("0"):
        return Decimal("0").scaleb(-places)
    return rounded


def round_power(value: Decimal) -> Decimal:
    """Round power measurements to 6 decimal places."""
    return quantize_decimal(value, POWER_DECIMAL_PLACES)


def round_pue(value: Decimal) -> Decimal:
    """Round PUE values to 4 decimal places."""
    return quantize_decimal(value, PUE_DECIMAL_PLACES)


def round_percentage(value: Decimal) -> Decimal:
    """Round percentages (DCiE and shares) to 2 decimal places."""
    return quantize_decimal(value, PERCENT_DECIMAL_PLACES)


def allocate_percentage_shares(
    parts: Sequence[Decimal],
    total: Decimal,
    *,
    places: int = PERCENT_DECIMAL_PLACES,
) -> list[Decimal]:
    """Allocate percentage shares using largest-remainder rounding so shares sum to 100.00."""
    if not parts:
        return []
    if total <= Decimal("0"):
        raise DomainValidationError("Total facility power must be greater than zero.")

    with decimal_context():
        scale = Decimal(10) ** places
        target_units = int(Decimal("100") * scale)
        exact_units_list: list[Decimal] = []
        floors: list[int] = []
        remainders: list[Decimal] = []

        for part in parts:
            exact_units = (part / total) * Decimal("100") * scale
            floored = int(exact_units.to_integral_value(rounding=ROUND_FLOOR))
            exact_units_list.append(exact_units)
            floors.append(floored)
            remainders.append(exact_units - Decimal(floored))

        shortfall = target_units - sum(floors)
        if shortfall > 0:
            ranked_indices = sorted(
                range(len(parts)),
                key=lambda idx: (-remainders[idx], -exact_units_list[idx], idx),
            )
            for idx in ranked_indices[:shortfall]:
                floors[idx] += 1

        return [Decimal(units).scaleb(-places) for units in floors]


def _trim_extra_decimal_zeros(value: Decimal, min_places: int = 2) -> str:
    """Format Decimal with at least min_places decimals while trimming extra trailing zeros."""
    text = format(value, "f")
    if "." not in text:
        return f"{text}.{'0' * min_places}"
    whole, frac = text.split(".", 1)
    if len(frac) <= min_places:
        return f"{whole}.{frac.ljust(min_places, '0')}"
    trimmed_frac = frac.rstrip("0")
    if len(trimmed_frac) < min_places:
        trimmed_frac = frac[:min_places]
    return f"{whole}.{trimmed_frac}"


def format_pue_for_display(raw_pue: Decimal) -> tuple[str, str]:
    """Format PUE and overhead-per-IT for explanations without misleading 1.00 rounding."""
    if raw_pue == Decimal("1"):
        return ("1.00", "0.00")

    with decimal_context():
        overhead = raw_pue - Decimal("1")
        for places in (2, 3, 4, 5, 6, 8, 10, 12):
            q_pue = quantize_decimal(raw_pue, places)
            q_overhead = quantize_decimal(overhead, places)
            if q_pue > Decimal("1") and q_overhead > Decimal("0"):
                return (
                    _trim_extra_decimal_zeros(q_pue, min_places=2),
                    _trim_extra_decimal_zeros(q_overhead, min_places=2),
                )

        # Fallback for extraordinarily tiny positive overhead (< 1e-12)
        return (
            _trim_extra_decimal_zeros(raw_pue.normalize(), min_places=2),
            _trim_extra_decimal_zeros(overhead.normalize(), min_places=2),
        )
