"""Shared Pydantic v2 schema types, Decimal validators, and error envelope models."""

from decimal import Decimal
from typing import Annotated, Any

from pydantic import BaseModel, BeforeValidator, Field, PlainSerializer

from app.core.numeric import to_decimal


def _validate_non_negative_decimal(value: Any) -> Decimal:
    dec = to_decimal(value, "Power value")
    if dec < Decimal("0"):
        raise ValueError("Power value cannot be negative.")
    return dec


def _validate_positive_decimal(value: Any) -> Decimal:
    dec = to_decimal(value, "Power value")
    if dec <= Decimal("0"):
        raise ValueError("Power value must be greater than zero.")
    return dec


def _validate_optional_non_negative_decimal(value: Any) -> Decimal | None:
    if value is None:
        return None
    if isinstance(value, str) and not value.strip():
        return None
    return _validate_non_negative_decimal(value)


def _validate_optional_positive_decimal(value: Any) -> Decimal | None:
    if value is None:
        return None
    if isinstance(value, str) and not value.strip():
        return None
    return _validate_positive_decimal(value)


NonNegativePower = Annotated[Decimal, BeforeValidator(_validate_non_negative_decimal)]
PositivePower = Annotated[Decimal, BeforeValidator(_validate_positive_decimal)]
OptionalNonNegativePower = Annotated[
    Decimal | None, BeforeValidator(_validate_optional_non_negative_decimal)
]
OptionalPositivePower = Annotated[
    Decimal | None, BeforeValidator(_validate_optional_positive_decimal)
]

# Keep Decimal inside Python domain/service layers while emitting JSON numbers for API consumers.
JsonDecimal = Annotated[
    Decimal,
    PlainSerializer(lambda v: float(v), return_type=float, when_used="json"),
]


class ErrorDetailSchema(BaseModel):
    """Single field-level validation or domain error item."""

    field: str
    message: str


class ErrorResponseSchema(BaseModel):
    """Unified JSON error envelope returned for all 4xx and 5xx API errors."""

    detail: str
    code: str
    errors: list[ErrorDetailSchema] = Field(default_factory=list)
