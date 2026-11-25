"""API integration tests for v1 endpoints, auth, security headers, rate limits, and logging."""

import json
import logging
from pathlib import Path

import pytest
from app.api.deps import get_app_settings
from app.config import Settings
from app.main import create_app
from fastapi.testclient import TestClient
from pydantic import ValidationError


def test_v1_calculate_compare_and_history_lifecycle(tmp_path: Path) -> None:
    settings = Settings(
        app_env="development",
        database_path=tmp_path / "v1.db",
        enable_history_db=True,
    )
    app = create_app(settings)
    with TestClient(app, base_url="http://127.0.0.1") as client:
        # Liveness and readiness
        live = client.get("/health/live")
        assert live.status_code == 200
        assert live.json()["status"] == "alive"

        ready = client.get("/health/ready")
        assert ready.status_code == 200
        assert ready.json()["database_ok"] is True

        # v1 calculate
        calc = client.post(
            "/api/v1/calculate",
            json={
                "unit": "kW",
                "servers_power": 350,
                "storage_power": 100,
                "networking_power": 50,
                "cooling_power": 200,
                "total_facility_power": 800,
            },
        )
        assert calc.status_code == 200
        assert calc.json()["pue"] == 1.6

        # v1 compare
        cmp_res = client.post(
            "/api/v1/compare",
            json={
                "configurations": [
                    {
                        "configuration_name": "Cfg 1",
                        "it_equipment_power": 500,
                        "cooling_power": 200,
                        "total_facility_power": 800,
                    },
                    {
                        "configuration_name": "Cfg 2",
                        "it_equipment_power": 500,
                        "cooling_power": 100,
                        "total_facility_power": 650,
                    },
                ]
            },
        )
        assert cmp_res.status_code == 200
        assert cmp_res.json()["best_configuration"] == "Cfg 2"
        assert cmp_res.json()["is_tie"] is False

        # v1 CRUD with Location header, get-by-id, pagination, delete, 404, 422
        created = client.post(
            "/api/v1/configurations",
            json={
                "configuration_name": "Rack V1",
                "unit": "kW",
                "it_equipment_power": 500,
                "cooling_power": 200,
                "total_facility_power": 800,
            },
        )
        assert created.status_code == 201
        config_id = created.json()["id"]
        assert created.headers["location"] == f"/api/v1/configurations/{config_id}"

        single = client.get(f"/api/v1/configurations/{config_id}")
        assert single.status_code == 200
        assert single.json()["configuration_name"] == "Rack V1"

        listed = client.get("/api/v1/configurations?limit=10&offset=0")
        assert listed.status_code == 200
        page = listed.json()
        assert page["enabled"] is True
        assert page["total"] == 1
        assert page["limit"] == 10
        assert page["offset"] == 0
        assert len(page["items"]) == 1

        assert client.get("/api/v1/configurations/9999").status_code == 404
        assert client.get("/api/v1/configurations/0").status_code == 422

        deleted = client.delete(f"/api/v1/configurations/{config_id}")
        assert deleted.status_code == 200
        assert client.get(f"/api/v1/configurations/{config_id}").status_code == 404


def test_deprecated_api_aliases_emit_deprecation_headers(tmp_path: Path) -> None:
    settings = Settings(
        app_env="development",
        database_path=tmp_path / "compat.db",
        enable_history_db=True,
    )
    app = create_app(settings)
    with TestClient(app, base_url="http://127.0.0.1") as client:
        res = client.post(
            "/api/calculate",
            json={
                "it_equipment_power": 500,
                "cooling_power": 200,
                "total_facility_power": 800,
            },
        )
        assert res.status_code == 200
        assert res.headers.get("deprecation") == "true"
        assert "/api/v1/calculate" in res.headers.get("link", "")

        saved = client.post(
            "/api/configurations",
            json={
                "configuration_name": "Compat Config",
                "it_equipment_power": 500,
                "cooling_power": 200,
                "total_facility_power": 800,
            },
        )
        assert saved.status_code == 201
        cid = saved.json()["id"]
        assert saved.headers.get("deprecation") == "true"
        assert client.get(f"/api/configurations/{cid}").status_code == 200


def test_production_startup_requires_api_keys() -> None:
    with pytest.raises(ValidationError, match="API_KEYS"):
        Settings(app_env="production", api_keys=[])


def test_api_key_authentication_bearer_x_api_key_and_readonly_403(tmp_path: Path) -> None:
    settings = Settings(
        app_env="production",
        database_path=tmp_path / "auth.db",
        api_keys=["secret-admin-key"],
        readonly_api_keys=["secret-read-key"],
        require_auth_for_compute=True,
        allowed_hosts=["127.0.0.1", "testserver"],
    )
    app = create_app(settings)
    with TestClient(app, base_url="http://127.0.0.1") as client:
        # Dashboard loads without secrets and signals auth-required UI state
        dash = client.get("/")
        assert dash.status_code == 200
        assert 'data-history-auth-required="true"' in dash.text
        assert "secret-admin-key" not in dash.text
        assert "/docs" not in dash.text

        # Missing / invalid keys -> 401 with unified error envelope
        no_auth = client.get("/api/v1/configurations")
        assert no_auth.status_code == 401
        assert no_auth.json()["code"] == "UNAUTHORIZED"
        assert no_auth.json()["errors"] == []

        bad_auth = client.post(
            "/api/v1/calculate",
            headers={"X-API-Key": "wrong-key"},
            json={"it_equipment_power": 500, "cooling_power": 200, "total_facility_power": 800},
        )
        assert bad_auth.status_code == 401

        # Read-only key allowed on GET / compute, forbidden (403) on POST/DELETE history
        ro_list = client.get("/api/v1/configurations", headers={"X-API-Key": "secret-read-key"})
        assert ro_list.status_code == 200

        ro_write = client.post(
            "/api/v1/configurations",
            headers={"Authorization": "Bearer secret-read-key"},
            json={
                "configuration_name": "Forbidden Write",
                "it_equipment_power": 500,
                "cooling_power": 200,
                "total_facility_power": 800,
            },
        )
        assert ro_write.status_code == 403
        assert ro_write.json()["code"] == "FORBIDDEN"

        # Full key succeeds via Bearer and X-API-Key
        ok_write = client.post(
            "/api/v1/configurations",
            headers={"Authorization": "Bearer secret-admin-key"},
            json={
                "configuration_name": "Authorized Write",
                "it_equipment_power": 500,
                "cooling_power": 200,
                "total_facility_power": 800,
            },
        )
        assert ok_write.status_code == 201


def test_security_headers_csp_hsts_trusted_host_and_request_id(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    settings = Settings(
        app_env="production",
        database_path=tmp_path / "sec.db",
        api_keys=["key-1"],
        allowed_hosts=["example.internal", "127.0.0.1"],
        trusted_proxies=["testclient", "127.0.0.1"],
        hsts_enabled=True,
    )
    app = create_app(settings)
    with caplog.at_level(logging.INFO, logger="app.access"):
        with TestClient(app, base_url="http://127.0.0.1") as client:
            plain = client.get("/health/live", headers={"X-Request-ID": "req-abc-123"})
            assert plain.status_code == 200
            assert plain.headers["x-request-id"] == "req-abc-123"
            assert plain.headers["x-content-type-options"] == "nosniff"
            assert plain.headers["x-frame-options"] == "DENY"
            assert plain.headers["referrer-policy"] == "no-referrer"
            assert "default-src 'self'" in plain.headers["content-security-policy"]
            assert "style-src 'self'" in plain.headers["content-security-policy"]
            assert "strict-transport-security" not in plain.headers

            https_res = client.get(
                "/health/live",
                headers={"X-Forwarded-Proto": "https"},
            )
            assert https_res.status_code == 200
            assert "max-age=31536000" in https_res.headers["strict-transport-security"]
            assert len(https_res.headers["x-request-id"]) == 32

            bad_host = client.get("/health/live", headers={"Host": "evil.attacker.example"})
            assert bad_host.status_code == 400
            assert "x-request-id" in bad_host.headers


def test_streamed_oversized_body_returns_413_and_rate_limit_429(tmp_path: Path) -> None:
    settings = Settings(
        app_env="development",
        database_path=tmp_path / "limits.db",
        max_body_bytes=2048,
        rate_limit_enabled=True,
        rate_limit_requests_per_minute=3,
        rate_limit_write_per_minute=2,
    )
    app = create_app(settings)
    with TestClient(app, base_url="http://127.0.0.1") as client:
        # Chunked/streamed body without Content-Length exceeding 2048 bytes -> 413
        def chunk_gen():
            yield b'{"configuration_name":"'
            yield b"X" * 2500
            yield b'","it_equipment_power":500,"cooling_power":200,"total_facility_power":800}'

        stream_res = client.post(
            "/api/v1/calculate",
            content=chunk_gen(),
            headers={"Content-Type": "application/json"},
        )
        assert stream_res.status_code == 413
        assert stream_res.json()["code"] == "PAYLOAD_TOO_LARGE"

        # Exceed general rate limit (3/min; 1st request already counted above or counts cleanly)
        statuses = [
            client.post(
                "/api/v1/calculate",
                json={"it_equipment_power": 500, "cooling_power": 200, "total_facility_power": 800},
            ).status_code
            for _ in range(4)
        ]
        assert 429 in statuses


def test_dependency_override_and_unhandled_500_envelope(tmp_path: Path) -> None:
    settings = Settings(
        app_env="development",
        database_path=tmp_path / "override.db",
        enable_history_db=True,
    )
    app = create_app(settings)

    @app.get("/_test_boom")
    def boom() -> None:
        raise RuntimeError("sensitive internal path /etc/passwd")

    with TestClient(app, base_url="http://127.0.0.1", raise_server_exceptions=False) as client:
        boom_res = client.get("/_test_boom")
        assert boom_res.status_code == 500
        body = boom_res.json()
        assert body["code"] == "INTERNAL_SERVER_ERROR"
        assert body["errors"] == []
        assert "sensitive" not in body["detail"]
        assert "x-request-id" in boom_res.headers

        # Test app.dependency_overrides[get_app_settings]
        override_settings = Settings(
            app_env="development",
            database_path=tmp_path / "override.db",
            enable_history_db=False,
        )
        app.dependency_overrides[get_app_settings] = lambda: override_settings
        try:
            health = client.get("/health/ready")
            assert health.status_code == 200
            assert health.json()["database"] == "disabled"
        finally:
            app.dependency_overrides.clear()


def test_json_logging_formatter_emits_valid_json(tmp_path: Path) -> None:
    from app.logging_config import JsonLogFormatter, request_id_ctx

    formatter = JsonLogFormatter()
    token = request_id_ctx.set("req-json-99")
    try:
        record = logging.LogRecord(
            name="app.access",
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg="GET /health -> 200",
            args=(),
            exc_info=None,
        )
        record.method = "GET"
        record.path = "/health"
        record.status_code = 200
        record.duration_ms = 1.25
        rendered = json.loads(formatter.format(record))
        assert rendered["request_id"] == "req-json-99"
        assert rendered["status_code"] == 200
        assert rendered["duration_ms"] == 1.25
    finally:
        request_id_ctx.reset(token)
