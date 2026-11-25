"""Repository protocol and domain-aligned persistence records."""

from dataclasses import dataclass
from decimal import Decimal
from typing import Protocol

from app.core.calculations import CalculationResult
from app.core.units import PowerUnit


@dataclass(frozen=True)
class ConfigurationCreate:
    """Data required to persist a validated, server-calculated configuration."""

    configuration_name: str
    result: CalculationResult


@dataclass(frozen=True)
class ConfigurationRecord:
    """Persisted configuration record with exact Decimal values restored at the boundary."""

    id: int
    configuration_name: str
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
    created_at: str


@dataclass(frozen=True)
class ConfigurationPage:
    """Paginated slice of saved configurations."""

    items: list[ConfigurationRecord]
    total: int
    limit: int
    offset: int


class ConfigurationRepository(Protocol):
    """Persistence contract abstracting storage engines (SQLite now, PostgreSQL-ready)."""

    def initialize(self) -> None:
        """Prepare schema and migrations once at startup."""
        ...

    def add(self, config: ConfigurationCreate) -> ConfigurationRecord:
        """Persist a new configuration and return the stored record."""
        ...

    def list(self, limit: int = 50, offset: int = 0) -> ConfigurationPage:
        """List saved configurations newest-first with total count."""
        ...

    def get(self, config_id: int) -> ConfigurationRecord | None:
        """Fetch a single saved configuration by ID, or None if missing."""
        ...

    def delete(self, config_id: int) -> bool:
        """Delete a saved configuration by ID. Return True if a row was removed."""
        ...

    def ping(self) -> bool:
        """Verify database connectivity and write readiness."""
        ...
