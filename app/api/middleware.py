"""Pure ASGI middleware for request correlation, logging, body limits, rate limits, and security headers."""

import json
import logging
import re
import threading
import time
import uuid
from collections import deque
from collections.abc import Callable

from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.api.errors import build_error_payload
from app.logging_config import request_id_ctx

logger = logging.getLogger("app.access")

_VALID_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{1,64}$")

CSP_POLICY = (
    "default-src 'self'; "
    "img-src 'self' data:; "
    "style-src 'self'; "
    "script-src 'self'; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "frame-ancestors 'none'; "
    "form-action 'self'"
)

DEV_HMR_CSP_POLICY = (
    "default-src 'self'; "
    "img-src 'self' data:; "
    "style-src 'self' 'unsafe-inline'; "
    "script-src 'self' 'unsafe-inline' http://127.0.0.1:5173 http://localhost:5173; "
    "connect-src 'self' ws://127.0.0.1:5173 ws://localhost:5173 http://127.0.0.1:5173 http://localhost:5173; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "frame-ancestors 'none'; "
    "form-action 'self'"
)


class _BodyTooLargeError(BaseException):
    """Internal sentinel raised when a streamed HTTP request body exceeds MAX_BODY_BYTES."""


def _header_value(scope: Scope, name: bytes) -> str | None:
    lower_name = name.lower()
    for key, val in scope.get("headers", []):
        if key.lower() == lower_name:
            return str(val.decode("latin-1")).strip()
    return None


def _is_https_request(scope: Scope, trusted_proxies: set[str]) -> bool:
    if scope.get("scheme") == "https":
        return True
    client = scope.get("client")
    peer_ip = client[0] if client else ""
    if peer_ip in trusted_proxies:
        forwarded_proto = _header_value(scope, b"x-forwarded-proto")
        if forwarded_proto and forwarded_proto.split(",")[0].strip().lower() == "https":
            return True
    return False


def _client_ip_from_scope(scope: Scope, trusted_proxies: set[str]) -> str:
    client = scope.get("client")
    peer_ip = client[0] if client else "unknown"
    if peer_ip in trusted_proxies:
        forwarded_for = _header_value(scope, b"x-forwarded-for")
        if forwarded_for:
            return forwarded_for.split(",")[0].strip() or peer_ip
    return peer_ip


async def _send_json_error(
    send: Send,
    status_code: int,
    detail: str,
    code: str,
    extra_headers: list[tuple[bytes, bytes]] | None = None,
) -> None:
    body = json.dumps(build_error_payload(detail=detail, code=code, errors=[])).encode("utf-8")
    headers: list[tuple[bytes, bytes]] = [
        (b"content-type", b"application/json"),
        (b"content-length", str(len(body)).encode("ascii")),
    ]
    if extra_headers:
        headers.extend(extra_headers)
    await send(
        {
            "type": "http.response.start",
            "status": status_code,
            "headers": headers,
        }
    )
    await send(
        {
            "type": "http.response.body",
            "body": body,
            "more_body": False,
        }
    )


class RequestBodyLimitMiddleware:
    """Reject HTTP payloads larger than max_body_bytes via Content-Length and stream metering."""

    def __init__(self, app: ASGIApp, max_body_bytes: int = 65536) -> None:
        self.app = app
        self.max_body_bytes = max_body_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        content_length_raw = _header_value(scope, b"content-length")
        if content_length_raw is not None:
            try:
                content_length = int(content_length_raw)
            except ValueError:
                await _send_json_error(
                    send,
                    400,
                    "Invalid Content-Length header.",
                    "BAD_REQUEST",
                )
                return
            if content_length < 0:
                await _send_json_error(
                    send,
                    400,
                    "Content-Length header cannot be negative.",
                    "BAD_REQUEST",
                )
                return
            if content_length > self.max_body_bytes:
                await _send_json_error(
                    send,
                    413,
                    f"Request body exceeds the maximum allowed size of {self.max_body_bytes} bytes.",
                    "PAYLOAD_TOO_LARGE",
                )
                return

        total_received = 0
        response_started = False

        async def guarded_receive() -> Message:
            nonlocal total_received
            message = await receive()
            if message["type"] == "http.request":
                chunk = message.get("body", b"")
                total_received += len(chunk)
                if total_received > self.max_body_bytes:
                    raise _BodyTooLargeError()
            return message

        async def tracked_send(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, guarded_receive, tracked_send)
        except _BodyTooLargeError:
            if not response_started:
                await _send_json_error(
                    send,
                    413,
                    f"Request body exceeds the maximum allowed size of {self.max_body_bytes} bytes.",
                    "PAYLOAD_TOO_LARGE",
                )


class RateLimitMiddleware:
    """Optional lightweight in-memory sliding-window rate limiter for non-Nginx deployments."""

    def __init__(
        self,
        app: ASGIApp,
        *,
        enabled: bool,
        requests_per_minute: int = 120,
        write_requests_per_minute: int = 30,
        trusted_proxies: list[str] | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.app = app
        self.enabled = enabled
        self.requests_per_minute = requests_per_minute
        self.write_requests_per_minute = write_requests_per_minute
        self.trusted_proxies = set(trusted_proxies or ["127.0.0.1"])
        self.clock = clock
        self._lock = threading.Lock()
        self._buckets: dict[tuple[str, str], deque[float]] = {}

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not self.enabled:
            await self.app(scope, receive, send)
            return

        path = str(scope.get("path", ""))
        if path.startswith("/static") or path.startswith("/health"):
            await self.app(scope, receive, send)
            return

        method = str(scope.get("method", "GET")).upper()
        is_write = method in {"POST", "PUT", "PATCH", "DELETE"} and "/configurations" in path
        bucket_name = "write" if is_write else "general"
        limit = self.write_requests_per_minute if is_write else self.requests_per_minute

        client_ip = _client_ip_from_scope(scope, self.trusted_proxies)
        now = self.clock()
        window_start = now - 60.0

        with self._lock:
            bucket = self._buckets.setdefault((client_ip, bucket_name), deque())
            while bucket and bucket[0] <= window_start:
                bucket.popleft()
            if len(bucket) >= limit:
                retry_after = max(1, int(bucket[0] + 60.0 - now) + 1)
                allowed = False
            else:
                bucket.append(now)
                retry_after = 0
                allowed = True

        if not allowed:
            await _send_json_error(
                send,
                429,
                "Rate limit exceeded. Please retry later.",
                "RATE_LIMIT_EXCEEDED",
                extra_headers=[(b"retry-after", str(retry_after).encode("ascii"))],
            )
            return

        await self.app(scope, receive, send)


class SecurityHeadersMiddleware:
    """Attach baseline HTTP security headers, strict CSP, and conditional HSTS."""

    def __init__(
        self,
        app: ASGIApp,
        *,
        hsts_enabled: bool = True,
        trusted_proxies: list[str] | None = None,
        allow_dev_hmr_csp: bool = False,
    ) -> None:
        self.app = app
        self.hsts_enabled = hsts_enabled
        self.trusted_proxies = set(trusted_proxies or ["127.0.0.1"])
        self.allow_dev_hmr_csp = allow_dev_hmr_csp

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        is_https = self.hsts_enabled and _is_https_request(scope, self.trusted_proxies)
        path = str(scope.get("path", ""))
        is_docs_route = path in {"/docs", "/redoc", "/docs/oauth2-redirect"}

        async def send_with_security_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                existing_keys = {k.lower() for k, _ in headers}

                defaults: list[tuple[bytes, bytes]] = [
                    (b"x-content-type-options", b"nosniff"),
                    (b"x-frame-options", b"DENY"),
                    (b"referrer-policy", b"no-referrer"),
                    (
                        b"permissions-policy",
                        b"accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
                    ),
                ]
                if not is_docs_route:
                    csp_policy = DEV_HMR_CSP_POLICY if self.allow_dev_hmr_csp else CSP_POLICY
                    defaults.append((b"content-security-policy", csp_policy.encode("ascii")))
                if is_https:
                    defaults.append(
                        (
                            b"strict-transport-security",
                            b"max-age=31536000; includeSubDomains",
                        )
                    )

                for key, val in defaults:
                    if key not in existing_keys:
                        headers.append((key, val))

                message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, send_with_security_headers)


class RequestContextMiddleware:
    """Generate/propagate X-Request-ID and emit structured request completion logs."""

    def __init__(
        self,
        app: ASGIApp,
        *,
        trusted_proxies: list[str] | None = None,
    ) -> None:
        self.app = app
        self.trusted_proxies = set(trusted_proxies or ["127.0.0.1"])

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        incoming_id = _header_value(scope, b"x-request-id")
        if incoming_id and _VALID_REQUEST_ID.fullmatch(incoming_id):
            req_id = incoming_id
        else:
            req_id = uuid.uuid4().hex

        state = scope.setdefault("state", {})
        if isinstance(state, dict):
            state["request_id"] = req_id

        token = request_id_ctx.set(req_id)
        start = time.perf_counter()
        status_code = 500
        method = str(scope.get("method", ""))
        path = str(scope.get("path", ""))
        client_ip = _client_ip_from_scope(scope, self.trusted_proxies)

        async def send_with_request_id(message: Message) -> None:
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = int(message.get("status", 500))
                headers = [
                    (k, v) for k, v in message.get("headers", []) if k.lower() != b"x-request-id"
                ]
                headers.append((b"x-request-id", req_id.encode("ascii")))
                message = {**message, "headers": headers}
            await send(message)

        try:
            await self.app(scope, receive, send_with_request_id)
        finally:
            duration_ms = round((time.perf_counter() - start) * 1000.0, 2)
            logger.info(
                "%s %s -> %d (%.2f ms)",
                method,
                path,
                status_code,
                duration_ms,
                extra={
                    "method": method,
                    "path": path,
                    "status_code": status_code,
                    "duration_ms": duration_ms,
                    "client_ip": client_ip,
                },
            )
            request_id_ctx.reset(token)
