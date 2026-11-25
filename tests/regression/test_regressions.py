"""Mandatory regression tests R-01 through R-14 capturing confirmed defects."""

import os
from pathlib import Path

import pytest
from app.main import app
from fastapi.testclient import TestClient


@pytest.fixture
def isolated_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_file = tmp_path / "regression.db"
    monkeypatch.setenv("ENABLE_HISTORY_DB", "true")
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    with TestClient(app, raise_server_exceptions=False) as client:
        yield client


@pytest.mark.parametrize("total_val", [1e24, 1e25, 1e308])
def test_r01_extreme_power_returns_422_never_500(
    isolated_client: TestClient, total_val: float
) -> None:
    response = isolated_client.post(
        "/api/calculate",
        json={
            "it_equipment_power": 1,
            "cooling_power": 0,
            "total_facility_power": total_val,
        },
    )
    assert response.status_code == 422


def test_r02_small_mw_00004_succeeds(isolated_client: TestClient) -> None:
    response = isolated_client.post(
        "/api/calculate",
        json={
            "unit": "MW",
            "it_equipment_power": 0.00004,
            "cooling_power": 0.00001,
            "total_facility_power": 0.00008,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["pue"] == 2.0
    assert data["dcie"] == 50.0


def test_r03_small_mw_00006_no_false_mismatch(isolated_client: TestClient) -> None:
    response = isolated_client.post(
        "/api/calculate",
        json={
            "unit": "MW",
            "it_equipment_power": 0.00006,
            "cooling_power": 0.00002,
            "total_facility_power": 0.00009,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["pue"] == 1.5


def test_r04_small_mw_00046_exact_pue(isolated_client: TestClient) -> None:
    response = isolated_client.post(
        "/api/calculate",
        json={
            "unit": "MW",
            "it_equipment_power": 0.00046,
            "cooling_power": 0,
            "total_facility_power": 0.0008,
        },
    )
    assert response.status_code == 200
    assert response.json()["pue"] == 1.7391


def test_r05_near_ideal_classified_very_efficient(isolated_client: TestClient) -> None:
    response = isolated_client.post(
        "/api/calculate",
        json={
            "unit": "kW",
            "it_equipment_power": 1000,
            "cooling_power": 0.04,
            "total_facility_power": 1000.04,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["efficiency_tier"] == "very_efficient"
    assert data["efficiency_status"] == "Very Efficient"


def test_r06_explanation_displays_1004_not_100(isolated_client: TestClient) -> None:
    response = isolated_client.post(
        "/api/calculate",
        json={
            "unit": "kW",
            "it_equipment_power": 1000,
            "cooling_power": 0,
            "total_facility_power": 1004,
        },
    )
    assert response.status_code == 200
    explanation = response.json()["pue_explanation"]
    assert "1.004" in explanation
    assert "A PUE of 1.00 " not in explanation


def test_r07_large_and_small_subsystems_no_precision_loss(isolated_client: TestClient) -> None:
    response = isolated_client.post(
        "/api/calculate",
        json={
            "unit": "W",
            "servers_power": 900000000000,
            "storage_power": 0.00006,
            "networking_power": 0.00006,
            "cooling_power": 10000000000,
            "total_facility_power": 950000000000,
        },
    )
    assert response.status_code == 200
    assert response.json()["other_facility_power"] == pytest.approx(39999999999.99988, abs=1e-4)

    # Exceeding the 1 TW physical ceiling (e.g. 1e13) must return 422 cleanly.
    over_limit = isolated_client.post(
        "/api/calculate",
        json={
            "unit": "W",
            "servers_power": 1e13,
            "storage_power": 0.0002,
            "networking_power": 0.0002,
            "cooling_power": 0,
            "total_facility_power": 1e13,
        },
    )
    assert over_limit.status_code == 422


def test_r08_percentage_shares_sum_exactly_100(isolated_client: TestClient) -> None:
    response = isolated_client.post(
        "/api/calculate",
        json={
            "unit": "kW",
            "it_equipment_power": 1,
            "cooling_power": 1,
            "total_facility_power": 3,
        },
    )
    assert response.status_code == 200
    data = response.json()
    total_share = round(
        data["it_share_percent"] + data["cooling_share_percent"] + data["other_share_percent"],
        2,
    )
    assert total_share == 100.0


def test_r09_identical_configurations_tie_handling(isolated_client: TestClient) -> None:
    response = isolated_client.post(
        "/api/compare",
        json={
            "configurations": [
                {
                    "configuration_name": "Config Alpha",
                    "it_equipment_power": 500,
                    "cooling_power": 200,
                    "total_facility_power": 800,
                },
                {
                    "configuration_name": "Config Beta",
                    "it_equipment_power": 500,
                    "cooling_power": 200,
                    "total_facility_power": 800,
                },
            ]
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["is_tie"] is True
    assert all("vs" not in rec["message"].lower() for rec in data["recommendations"])


def test_r10_partial_it_breakdown_preserves_null_and_skips_dominant_card(
    isolated_client: TestClient,
) -> None:
    response = isolated_client.post(
        "/api/calculate",
        json={
            "unit": "kW",
            "servers_power": 500,
            "cooling_power": 200,
            "total_facility_power": 800,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["storage_power"] is None
    assert data["networking_power"] is None
    assert all(rec["category"] != "it_load" for rec in data["recommendations"])


def test_r11_readonly_sqlite_returns_503_on_write_and_readiness(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_file = tmp_path / "readonly.db"
    monkeypatch.setenv("ENABLE_HISTORY_DB", "true")
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    with TestClient(app, raise_server_exceptions=False) as client:
        os.chmod(db_file, 0o444)
        try:
            health_res = client.get("/health")
            assert health_res.status_code == 503
            assert health_res.json()["database_ok"] is False

            ready_res = client.get("/health/ready")
            assert ready_res.status_code == 503

            write_res = client.post(
                "/api/v1/configurations",
                json={
                    "configuration_name": "Should Fail 503",
                    "it_equipment_power": 500,
                    "cooling_power": 200,
                    "total_facility_power": 800,
                },
            )
            assert write_res.status_code == 503
            assert write_res.json()["code"] == "DATABASE_UNAVAILABLE"
        finally:
            for suffix in ("", "-wal", "-shm"):
                p = Path(f"{db_file}{suffix}")
                if p.exists():
                    os.chmod(p, 0o644)


def test_r12_configurations_limit_500_returns_422(isolated_client: TestClient) -> None:
    assert isolated_client.get("/api/v1/configurations?limit=500").status_code == 422
    assert isolated_client.get("/api/configurations?limit=500").status_code == 422


def test_r13_oversized_json_request_returns_413(isolated_client: TestClient) -> None:
    oversized_name = "A" * 70000
    response = isolated_client.post(
        "/api/v1/calculate",
        json={
            "configuration_name": oversized_name,
            "it_equipment_power": 500,
            "cooling_power": 200,
            "total_facility_power": 800,
        },
    )
    assert response.status_code == 413
    data = response.json()
    assert data["code"] == "PAYLOAD_TOO_LARGE"
    assert data["errors"] == []


def test_r14_production_docs_returns_404_by_default(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("API_KEYS", "test-prod-key")
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "prod.db"))
    from app.main import create_app

    prod_app = create_app()
    with TestClient(prod_app, base_url="http://127.0.0.1") as prod_client:
        assert prod_client.get("/docs").status_code == 404
        assert prod_client.get("/redoc").status_code == 404
        assert prod_client.get("/openapi.json").status_code == 404
