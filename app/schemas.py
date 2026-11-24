"""Pydantic v2 request/response schemas and strict numerical validation."""

from decimal import Decimal
import math
from typing import Annotated, Any, Literal, Optional

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, model_validator

PowerUnit = Literal["kW", "MW", "W"]


def _coerce_finite_float(value: Any, *, field_label: str) -> float:
    """Validate finite numbers while rejecting booleans, empty strings, NaN, and Infinity."""
    if value is None:
        raise ValueError(f"{field_label} is required.")
    if isinstance(value, bool):
        raise ValueError(f"{field_label} must be a number, not a boolean.")
    if isinstance(value, str):
        cleaned = value.strip()
        if not cleaned:
            raise ValueError(f"{field_label} cannot be empty.")
        value = cleaned
    try:
        numeric = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{field_label} must be a valid finite number.") from exc
    if not math.isfinite(numeric):
        raise ValueError(f"{field_label} must be finite (NaN and Infinity are not allowed).")
    return numeric


def _validate_non_negative(value: Any) -> float:
    num = _coerce_finite_float(value, field_label="Power value")
    if num < 0:
        raise ValueError("Power value cannot be negative.")
    return num


def _validate_positive(value: Any) -> float:
    num = _coerce_finite_float(value, field_label="Power value")
    if num <= 0:
        raise ValueError("Power value must be greater than zero.")
    return num


def _validate_optional_non_negative(value: Any) -> Optional[float]:
    if value is None:
        return None
    if isinstance(value, str) and not value.strip():
        return None
    return _validate_non_negative(value)


def _validate_optional_positive(value: Any) -> Optional[float]:
    if value is None:
        return None
    if isinstance(value, str) and not value.strip():
        return None
    return _validate_positive(value)


NonNegativePower = Annotated[float, BeforeValidator(_validate_non_negative)]
PositivePower = Annotated[float, BeforeValidator(_validate_positive)]
OptionalNonNegativePower = Annotated[
    Optional[float], BeforeValidator(_validate_optional_non_negative)
]
OptionalPositivePower = Annotated[
    Optional[float], BeforeValidator(_validate_optional_positive)
]


class PowerCalculationRequest(BaseModel):
    """Input payload for calculating PUE, DCiE, and other facility power."""

    model_config = ConfigDict(extra="forbid")

    configuration_name: Optional[str] = Field(
        default=None,
        max_length=100,
        description="Optional descriptive label for the data centre configuration.",
    )
    unit: PowerUnit = Field(
        default="kW",
        description="Consistent power unit used across all inputs (kW, MW, or W).",
    )
    servers_power: OptionalNonNegativePower = Field(
        default=None,
        description="Power consumed by servers (optional if it_equipment_power is provided).",
    )
    storage_power: OptionalNonNegativePower = Field(
        default=None,
        description="Power consumed by storage systems (optional if it_equipment_power is provided).",
    )
    networking_power: OptionalNonNegativePower = Field(
        default=None,
        description="Power consumed by networking equipment (optional if it_equipment_power is provided).",
    )
    it_equipment_power: OptionalPositivePower = Field(
        default=None,
        description="Total IT equipment power (> 0). Calculated from servers + storage + networking when provided.",
    )
    cooling_power: NonNegativePower = Field(
        ...,
        description="Power consumed by cooling equipment (>= 0).",
    )
    total_facility_power: PositivePower = Field(
        ...,
        description="Total power consumed by the data centre facility (> 0 and >= IT + Cooling).",
    )

    @model_validator(mode="after")
    def validate_power_consistency(self) -> "PowerCalculationRequest":
        """Enforce IT power consistency and facility power >= IT + cooling."""
        if self.configuration_name is not None:
            stripped = self.configuration_name.strip()
            self.configuration_name = stripped or None

        has_breakdown = any(
            v is not None
            for v in (self.servers_power, self.storage_power, self.networking_power)
        )

        if has_breakdown:
            s_val = Decimal(str(0.0 if self.servers_power is None else self.servers_power))
            st_val = Decimal(str(0.0 if self.storage_power is None else self.storage_power))
            n_val = Decimal(
                str(0.0 if self.networking_power is None else self.networking_power)
            )
            it_sum = s_val + st_val + n_val
            if it_sum <= Decimal("0"):
                raise ValueError(
                    "Combined IT equipment power (servers + storage + networking) must be greater than zero."
                )
            if self.it_equipment_power is not None:
                direct_it = Decimal(str(self.it_equipment_power))
                if abs(direct_it - it_sum) > Decimal("0.0001"):
                    raise ValueError(
                        "it_equipment_power must equal servers_power + storage_power + networking_power."
                    )
            resolved_it = it_sum
        else:
            if self.it_equipment_power is None:
                raise ValueError(
                    "Provide either it_equipment_power or servers_power/storage_power/networking_power."
                )
            resolved_it = Decimal(str(self.it_equipment_power))

        total_dec = Decimal(str(self.total_facility_power))
        cooling_dec = Decimal(str(self.cooling_power))

        if total_dec < (resolved_it + cooling_dec):
            raise ValueError(
                f"Total facility power ({self.total_facility_power:g} {self.unit}) must be greater than or equal to "
                f"IT equipment power plus cooling power ({float(resolved_it + cooling_dec):g} {self.unit})."
            )

        return self


class RecommendationSchema(BaseModel):
    """Rule-based efficiency recommendation item."""

    category: str
    severity: str
    title: str
    message: str


class PowerCalculationResponse(BaseModel):
    """Calculated data centre efficiency results and recommendations."""

    configuration_name: Optional[str] = None
    unit: PowerUnit
    servers_power: Optional[float] = None
    storage_power: Optional[float] = None
    networking_power: Optional[float] = None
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
    recommendations: list[RecommendationSchema]


class NamedConfigurationInput(PowerCalculationRequest):
    """Configuration payload requiring a non-empty name (for comparison and persistence)."""

    configuration_name: str = Field(
        ...,
        min_length=1,
        max_length=100,
        description="Name identifying the configuration.",
    )

    @model_validator(mode="after")
    def require_non_empty_name(self) -> "NamedConfigurationInput":
        if not self.configuration_name or not self.configuration_name.strip():
            raise ValueError("configuration_name cannot be empty or whitespace.")
        self.configuration_name = self.configuration_name.strip()
        return self


class CompareConfigurationsRequest(BaseModel):
    """Request payload containing 2 or more configurations to compare."""

    model_config = ConfigDict(extra="forbid")

    configurations: list[NamedConfigurationInput] = Field(
        ...,
        min_length=2,
        max_length=20,
        description="List of at least two data centre configurations using the same unit.",
    )

    @model_validator(mode="after")
    def validate_uniform_units_and_names(self) -> "CompareConfigurationsRequest":
        units = {item.unit for item in self.configurations}
        if len(units) > 1:
            raise ValueError(
                "All configurations in a comparison must use the same power unit."
            )

        seen_names: set[str] = set()
        for item in self.configurations:
            key = item.configuration_name.casefold()
            if key in seen_names:
                raise ValueError(
                    f"Duplicate configuration name '{item.configuration_name}'. "
                    "Use distinct names for each compared configuration."
                )
            seen_names.add(key)
        return self


class ComparisonChartData(BaseModel):
    """Chart.js-friendly arrays for visual comparison."""

    labels: list[str]
    pue_values: list[float]
    dcie_values: list[float]
    it_power_values: list[float]
    cooling_power_values: list[float]
    other_power_values: list[float]


class CompareConfigurationsResponse(BaseModel):
    """Comparison summary, individual calculated configurations, and chart datasets."""

    unit: PowerUnit
    results: list[PowerCalculationResponse]
    best_configuration: str
    worst_configuration: str
    best_pue: float
    worst_pue: float
    best_dcie: float
    worst_dcie: float
    pue_spread: float
    dcie_spread: float
    equal_it_load: bool
    facility_power_difference: Optional[float] = None
    chart_data: ComparisonChartData
    recommendations: list[RecommendationSchema]


class SavedConfigurationItem(BaseModel):
    """Persisted configuration record retrieved from SQLite."""

    id: int
    configuration_name: str
    unit: PowerUnit
    servers_power: Optional[float] = None
    storage_power: Optional[float] = None
    networking_power: Optional[float] = None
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
    created_at: str


class ConfigurationListResponse(BaseModel):
    """Response for listing saved configuration history."""

    enabled: bool
    count: int
    configurations: list[SavedConfigurationItem]


class DeleteConfigurationResponse(BaseModel):
    """Response confirming deletion of a saved configuration."""

    deleted: bool
    id: int
    message: str


class HealthResponse(BaseModel):
    """Health check response."""

    status: str
    service: str
    environment: str
    database: str
    database_ok: bool
