"""Integration tests for FastAPI endpoints, Swagger docs, and optional SQLite storage."""

from pathlib import Path

import pytest
from app.main import app
from fastapi.testclient import TestClient


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """Create a TestClient backed by an isolated temporary SQLite database."""
    db_file = tmp_path / "test_configurations.db"
    monkeypatch.setenv("ENABLE_HISTORY_DB", "true")
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    with TestClient(app) as test_client:
        yield test_client


def test_dashboard_and_swagger_routes(client: TestClient) -> None:
    import re

    root_res = client.get("/")
    assert root_res.status_code == 200
    assert "Cloud-Based Data Centre Power Consumption and Efficiency Analyzer" in root_res.text
    assert '<div id="root"></div>' in root_res.text
    assert 'data-base-path="/"' in root_res.text

    docs_res = client.get("/docs")
    assert docs_res.status_code == 200

    openapi_res = client.get("/openapi.json")
    assert openapi_res.status_code == 200
    paths = openapi_res.json()["paths"]
    assert "/api/calculate" in paths
    assert "/api/compare" in paths
    assert "/api/configurations" in paths

    asset_urls = re.findall(r'(?:src|href)="(/static/dist/[^"]+)"', root_res.text)
    assert asset_urls, "Expected built SPA assets referenced in root HTML"
    for static_path in asset_urls:
        asset_res = client.get(static_path)
        assert asset_res.status_code == 200, f"Failed serving {static_path}"


def test_health_endpoint(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["database"] == "enabled"
    assert data["database_ok"] is True


def test_calculate_endpoint_reference_example(client: TestClient) -> None:
    response = client.post(
        "/api/calculate",
        json={
            "unit": "kW",
            "servers_power": 350,
            "storage_power": 100,
            "networking_power": 50,
            "cooling_power": 200,
            "total_facility_power": 800,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["it_equipment_power"] == 500.0
    assert data["cooling_power"] == 200.0
    assert data["other_facility_power"] == 100.0
    assert data["total_facility_power"] == 800.0
    assert data["pue"] == 1.6
    assert data["dcie"] == 62.5
    assert data["efficiency_status"] == "Moderate"
    assert len(data["recommendations"]) >= 3


def test_calculate_endpoint_rejects_invalid_inputs(client: TestClient) -> None:
    # Total < IT + Cooling
    res_low_total = client.post(
        "/api/calculate",
        json={
            "it_equipment_power": 500,
            "cooling_power": 200,
            "total_facility_power": 600,
        },
    )
    assert res_low_total.status_code == 422
    assert "greater than or equal to" in res_low_total.json()["detail"]

    # Manual PUE injection forbidden
    res_manual_pue = client.post(
        "/api/calculate",
        json={
            "it_equipment_power": 500,
            "cooling_power": 200,
            "total_facility_power": 800,
            "pue": 1.1,
        },
    )
    assert res_manual_pue.status_code == 422

    # Non-numeric string
    res_nan = client.post(
        "/api/calculate",
        json={
            "it_equipment_power": "NaN",
            "cooling_power": 200,
            "total_facility_power": 800,
        },
    )
    assert res_nan.status_code == 422


def test_compare_endpoint(client: TestClient) -> None:
    response = client.post(
        "/api/compare",
        json={
            "configurations": [
                {
                    "configuration_name": "Configuration A: Traditional",
                    "it_equipment_power": 500,
                    "cooling_power": 250,
                    "total_facility_power": 900,
                },
                {
                    "configuration_name": "Configuration B: Improved Cooling",
                    "it_equipment_power": 500,
                    "cooling_power": 150,
                    "total_facility_power": 750,
                },
                {
                    "configuration_name": "Configuration C: Optimized",
                    "it_equipment_power": 500,
                    "cooling_power": 80,
                    "total_facility_power": 625,
                },
            ]
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["best_configuration"] == "Configuration C: Optimized"
    assert data["best_pue"] == 1.25
    assert data["best_dcie"] == 80.0
    assert data["chart_data"]["labels"] == [
        "Configuration A: Traditional",
        "Configuration B: Improved Cooling",
        "Configuration C: Optimized",
    ]
    assert data["chart_data"]["pue_values"] == [1.8, 1.5, 1.25]
    assert data["chart_data"]["dcie_values"] == [55.56, 66.67, 80.0]


def test_configuration_history_crud(client: TestClient) -> None:
    # Initially empty
    empty_res = client.get("/api/configurations")
    assert empty_res.status_code == 200
    assert empty_res.json()["enabled"] is True
    assert empty_res.json()["count"] == 0

    # Save configuration
    create_res = client.post(
        "/api/configurations",
        json={
            "configuration_name": "Baseline Lab Rack",
            "unit": "kW",
            "servers_power": 350,
            "storage_power": 100,
            "networking_power": 50,
            "cooling_power": 200,
            "total_facility_power": 800,
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    config_id = created["id"]
    assert created["pue"] == 1.6
    assert created["dcie"] == 62.5
    assert created["other_facility_power"] == 100.0

    # List contains saved entry
    list_res = client.get("/api/configurations")
    assert list_res.status_code == 200
    assert list_res.json()["count"] == 1
    assert list_res.json()["configurations"][0]["configuration_name"] == "Baseline Lab Rack"

    # Delete entry
    del_res = client.delete(f"/api/configurations/{config_id}")
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True

    # Deleting missing ID returns 404
    missing_res = client.delete(f"/api/configurations/{config_id}")
    assert missing_res.status_code == 404

    # Invalid ID returns 422
    invalid_id_res = client.delete("/api/configurations/0")
    assert invalid_id_res.status_code == 422


def test_optional_database_disabled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENABLE_HISTORY_DB", "false")
    with TestClient(app) as disabled_client:
        health = disabled_client.get("/health").json()
        assert health["database"] == "disabled"
        assert health["database_ok"] is True

        list_res = disabled_client.get("/api/configurations")
        assert list_res.status_code == 200
        assert list_res.json() == {"enabled": False, "count": 0, "configurations": []}

        save_res = disabled_client.post(
            "/api/configurations",
            json={
                "configuration_name": "Test",
                "it_equipment_power": 500,
                "cooling_power": 200,
                "total_facility_power": 800,
            },
        )
        assert save_res.status_code == 503

        # Calculator remains fully operational
        calc_res = disabled_client.post(
            "/api/calculate",
            json={
                "it_equipment_power": 500,
                "cooling_power": 200,
                "total_facility_power": 800,
            },
        )
        assert calc_res.status_code == 200
        assert calc_res.json()["pue"] == 1.6
