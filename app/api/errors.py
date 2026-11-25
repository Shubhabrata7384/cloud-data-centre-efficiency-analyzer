"""Unified API error envelope, domain/repository exception mappings, and FastAPI handlers."""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.exceptions import DomainValidationError
from app.logging_config import request_id_ctx
from app.repository.errors import RepositoryError

logger = logging.getLogger(__name__)

HTTP_422_UNPROCESSABLE = 422

_STATUS_TO_CODE = {
    400: "BAD_REQUEST",
    401: "UNAUTHORIZED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    413: "PAYLOAD_TOO_LARGE",
    422: "VALIDATION_ERROR",
    429: "RATE_LIMIT_EXCEEDED",
    500: "INTERNAL_SERVER_ERROR",
    503: "SERVICE_UNAVAILABLE",
}


class AppError(Exception):
    """Application-level HTTP error rendered using the standard JSON envelope."""

    def __init__(
        self,
        status_code: int,
        detail: str,
        *,
        code: str | None = None,
        errors: list[dict[str, str]] | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail
        self.code = code or _STATUS_TO_CODE.get(status_code, "HTTP_ERROR")
        self.errors = errors or []
        self.headers = headers


def build_error_payload(
    detail: str,
    code: str,
    errors: list[dict[str, str]] | None = None,
) -> dict[str, object]:
    """Build the standardized JSON error envelope."""
    return {
        "detail": detail,
        "code": code,
        "errors": errors if errors is not None else [],
    }


def error_response(
    status_code: int,
    detail: str,
    *,
    code: str | None = None,
    errors: list[dict[str, str]] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    """Create a JSONResponse adhering strictly to the unified error envelope."""
    resolved_code = code or _STATUS_TO_CODE.get(status_code, "HTTP_ERROR")
    return JSONResponse(
        status_code=status_code,
        content=build_error_payload(detail=detail, code=resolved_code, errors=errors),
        headers=headers,
    )


def register_exception_handlers(application: FastAPI) -> None:
    """Register unified JSON handlers for validation, domain, persistence, HTTP, and 500 errors."""

    @application.exception_handler(AppError)
    async def app_error_handler(_: Request, exc: AppError) -> JSONResponse:
        return error_response(
            exc.status_code,
            exc.detail,
            code=exc.code,
            errors=exc.errors,
            headers=exc.headers,
        )

    @application.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        _: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        errors: list[dict[str, str]] = []
        for err in exc.errors():
            loc = ".".join(str(part) for part in err.get("loc", []) if part != "body")
            msg = str(err.get("msg", "Invalid input"))
            if msg.startswith("Value error, "):
                msg = msg[len("Value error, ") :]
            errors.append({"field": loc or "request", "message": msg})

        summary = errors[0]["message"] if errors else "Invalid request payload."
        return error_response(
            HTTP_422_UNPROCESSABLE,
            summary,
            code="VALIDATION_ERROR",
            errors=errors,
        )

    @application.exception_handler(DomainValidationError)
    async def domain_validation_handler(
        _: Request,
        exc: DomainValidationError,
    ) -> JSONResponse:
        errors = [{"field": exc.field, "message": str(exc)}] if exc.field else []
        return error_response(
            HTTP_422_UNPROCESSABLE,
            str(exc),
            code=exc.code,
            errors=errors,
        )

    @application.exception_handler(RepositoryError)
    async def repository_error_handler(_: Request, exc: RepositoryError) -> JSONResponse:
        logger.error("Persistence operation failed: %s", exc)
        return error_response(
            503,
            "Configuration storage is temporarily unavailable.",
            code="DATABASE_UNAVAILABLE",
            errors=[],
        )

    @application.exception_handler(StarletteHTTPException)
    async def http_exception_handler(
        _: Request,
        exc: StarletteHTTPException,
    ) -> JSONResponse:
        detail = exc.detail if isinstance(exc.detail, str) else "Request error."
        return error_response(
            exc.status_code,
            detail,
            code=_STATUS_TO_CODE.get(exc.status_code, "HTTP_ERROR"),
            errors=[],
            headers=dict(exc.headers) if exc.headers else None,
        )

    @application.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled server error: %s", exc)
        req_id = getattr(request.state, "request_id", None)
        if not isinstance(req_id, str) or not req_id:
            ctx_id = request_id_ctx.get()
            req_id = ctx_id if ctx_id and ctx_id != "-" else None
        headers = {
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
        }
        if req_id:
            headers["X-Request-ID"] = req_id
        return error_response(
            500,
            "An unexpected internal server error occurred.",
            code="INTERNAL_SERVER_ERROR",
            errors=[],
            headers=headers,
        )
