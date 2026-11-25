"""Repository-layer persistence exceptions."""


class RepositoryError(Exception):
    """Base exception raised for persistence failures."""


class RepositoryUnavailable(RepositoryError):
    """Raised when the persistence backend is unreachable, locked, or read-only."""


class RepositoryIntegrityError(RepositoryError):
    """Raised when a database constraint or integrity check fails."""
