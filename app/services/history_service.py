"""Application service coordinating configuration history operations and health probes."""

import logging

from app.core.calculations import CalculationInput, calculate_power_metrics
from app.repository.base import (
    ConfigurationCreate,
    ConfigurationPage,
    ConfigurationRecord,
    ConfigurationRepository,
)
from app.repository.errors import RepositoryError, RepositoryUnavailable

logger = logging.getLogger(__name__)


class HistoryService:
    """Coordinates domain calculations and repository-backed persistence."""

    def __init__(
        self,
        repository: ConfigurationRepository | None,
        *,
        enabled: bool,
    ) -> None:
        self._repository = repository
        self._enabled = enabled

    @property
    def enabled(self) -> bool:
        return self._enabled and self._repository is not None

    def _require_repository(self) -> ConfigurationRepository:
        if not self._enabled or self._repository is None:
            raise RepositoryUnavailable(
                "Configuration history storage is disabled (ENABLE_HISTORY_DB=false)."
            )
        return self._repository

    def list_configurations(
        self,
        *,
        limit: int = 50,
        offset: int = 0,
    ) -> ConfigurationPage | None:
        """List saved configurations when history is enabled, or None when disabled."""
        if not self._enabled or self._repository is None:
            return None
        return self._repository.list(limit=limit, offset=offset)

    def get_configuration(self, config_id: int) -> ConfigurationRecord | None:
        """Retrieve a single saved configuration by ID."""
        repo = self._require_repository()
        return repo.get(config_id)

    def save_configuration(
        self,
        configuration_name: str,
        calc_input: CalculationInput,
    ) -> ConfigurationRecord:
        """Compute metrics on the server and persist the configuration."""
        repo = self._require_repository()
        result = calculate_power_metrics(calc_input)
        return repo.add(
            ConfigurationCreate(
                configuration_name=configuration_name,
                result=result,
            )
        )

    def delete_configuration(self, config_id: int) -> bool:
        """Delete a saved configuration by ID."""
        repo = self._require_repository()
        return repo.delete(config_id)

    def check_readiness(self) -> tuple[bool, str]:
        """Check persistence readiness with a genuine write probe when enabled."""
        if not self._enabled:
            return True, "disabled"
        if self._repository is None:
            return False, "error"
        try:
            ok = self._repository.ping()
            return (True, "enabled") if ok else (False, "error")
        except RepositoryError as exc:
            logger.warning("Database readiness probe failed: %s", exc)
            return False, "error"
