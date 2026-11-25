"""Domain-level validation and numerical range exceptions."""


class DomainValidationError(ValueError):
    """Raised when domain inputs violate business or physical invariants."""

    def __init__(
        self,
        message: str,
        *,
        field: str | None = None,
        code: str = "VALIDATION_ERROR",
    ) -> None:
        super().__init__(message)
        self.field = field
        self.code = code


class CalculationRangeError(DomainValidationError):
    """Raised when power values or arithmetic exceed physical or numeric limits."""

    def __init__(
        self,
        message: str,
        *,
        field: str | None = None,
        code: str = "CALCULATION_RANGE_ERROR",
    ) -> None:
        super().__init__(message, field=field, code=code)
