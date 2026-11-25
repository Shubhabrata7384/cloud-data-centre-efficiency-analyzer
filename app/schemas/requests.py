"""Pydantic v2 request schemas enforcing Decimal parsing and physical invariants."""

from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.numeric import IT_BREAKDOWN_TOLERANCE, decimal_context
from app.core.units import PowerUnit, validate_power_bound
from app.schemas.common import (
    NonNegativePower,
    OptionalNonNegativePower,
    OptionalPositivePower,
    PositivePower,
)


def _fmt_decimal(value: Decimal) -> str:
    text = format(value, "f")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text


class PowerCalculationRequest(BaseModel):
    """Input payload for calculating PUE, DCiE, and other facility power."""

    model_config = ConfigDict(extra="forbid")

    configuration_name: str | None = Field(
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
        description="Power consumed by servers (optional if other IT inputs are provided).",
    )
    storage_power: OptionalNonNegativePower = Field(
        default=None,
        description="Power consumed by storage systems (optional if other IT inputs are provided).",
    )
    networking_power: OptionalNonNegativePower = Field(
        default=None,
        description="Power consumed by networking equipment (optional if other IT inputs are provided).",
    )
    it_equipment_power: OptionalPositivePower = Field(
        default=None,
        description="Total IT equipment power (> 0). Calculated from breakdown inputs when provided.",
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
        """Enforce physical bounds, IT breakdown consistency, and facility >= IT + cooling."""
        if self.configuration_name is not None:
            stripped = self.configuration_name.strip()
            self.configuration_name = stripped or None

        for label, field_key, value in (
            ("Servers power", "servers_power", self.servers_power),
            ("Storage power", "storage_power", self.storage_power),
            ("Networking power", "networking_power", self.networking_power),
            ("IT equipment power", "it_equipment_power", self.it_equipment_power),
            ("Cooling power", "cooling_power", self.cooling_power),
            ("Total facility power", "total_facility_power", self.total_facility_power),
        ):
            if value is not None:
                validate_power_bound(value, self.unit, field_label=label, field=field_key)

        breakdown_parts = [
            v
            for v in (self.servers_power, self.storage_power, self.networking_power)
            if v is not None
        ]

        with decimal_context():
            if breakdown_parts:
                it_sum = sum(breakdown_parts, Decimal("0"))
                if it_sum <= Decimal("0"):
                    raise ValueError(
                        "Combined IT equipment power (servers + storage + networking) must be greater than zero."
                    )
                validate_power_bound(
                    it_sum,
                    self.unit,
                    field_label="Combined IT equipment power",
                    field="it_equipment_power",
                )
                if self.it_equipment_power is not None:
                    if abs(self.it_equipment_power - it_sum) > IT_BREAKDOWN_TOLERANCE:
                        raise ValueError(
                            "it_equipment_power must equal servers_power + storage_power + networking_power."
                        )
                resolved_it = it_sum
            else:
                if self.it_equipment_power is None:
                    raise ValueError(
                        "Provide either it_equipment_power or servers_power/storage_power/networking_power."
                    )
                resolved_it = self.it_equipment_power

            required_total = resolved_it + self.cooling_power
            if self.total_facility_power < required_total:
                raise ValueError(
                    f"Total facility power ({_fmt_decimal(self.total_facility_power)} {self.unit}) "
                    f"must be greater than or equal to IT equipment power plus cooling power "
                    f"({_fmt_decimal(required_total)} {self.unit})."
                )

        return self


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
    """Request payload containing 2 to 20 configurations to compare."""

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
            raise ValueError("All configurations in a comparison must use the same power unit.")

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
