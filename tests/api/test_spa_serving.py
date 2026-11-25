"""Tests for serving the built React SPA bundle, metadata attributes, and SRI hashes."""

import json
import re
from pathlib import Path

from app.api import web
from app.config import Settings
from app.main import create_app
from fastapi.testclient import TestClient


def test_root_spa_routes_and_app_redirect_after_cutover(tmp_path: Path) -> None:
    settings = Settings(
        app_env="development",
        database_path=tmp_path / "spa_root.db",
        allowed_hosts=["127.0.0.1", "testserver"],
        enable_spa=True,
        serve_spa_at_root=True,
    )
    app = create_app(settings)
    with TestClient(app, base_url="http://127.0.0.1") as client:
        for route in ("/", "/compare", "/history", "/settings"):
            res = client.get(route)
            assert res.status_code == 200
            assert res.headers.get("cache-control") == "no-store"
            assert "Content-Security-Policy" in res.headers
            assert "script-src 'self'" in res.headers["Content-Security-Policy"]
            assert 'data-base-path="/"' in res.text
            assert re.search(r'<meta\s+name="history-auth-required"\s+content="false"', res.text)
            assert re.search(r'<meta\s+name="docs-enabled"\s+content="true"', res.text)
            assert 'integrity="sha384-' in res.text
            assert "/static/dist/assets/" in res.text
            assert "<script>" not in res.text
            assert "<style>" not in res.text

        redir_root = client.get("/app", follow_redirects=False)
        assert redir_root.status_code == 307
        assert redir_root.headers["location"] == "/"

        redir_sub = client.get("/app/history?limit=10", follow_redirects=False)
        assert redir_sub.status_code == 307
        assert redir_sub.headers["location"] == "/history?limit=10"


def test_spa_preview_rollback_routes(tmp_path: Path) -> None:
    settings = Settings(
        app_env="development",
        database_path=tmp_path / "spa_preview.db",
        allowed_hosts=["127.0.0.1", "testserver"],
        enable_spa=True,
        serve_spa_at_root=False,
    )
    app = create_app(settings)
    with TestClient(app, base_url="http://127.0.0.1") as client:
        redir = client.get("/?foo=1", follow_redirects=False)
        assert redir.status_code == 307
        assert redir.headers["location"] == "/app?foo=1"

        res = client.get("/app")
        assert res.status_code == 200
        assert 'data-base-path="/app"' in res.text
        assert 'integrity="sha384-' in res.text


def test_spa_production_security_invariants(tmp_path: Path) -> None:
    settings = Settings(
        app_env="production",
        database_path=tmp_path / "spa_prod.db",
        api_keys=["secret-admin-key"],
        allowed_hosts=["127.0.0.1", "testserver"],
        enable_spa=True,
        serve_spa_at_root=True,
    )
    app = create_app(settings)
    with TestClient(app, base_url="http://127.0.0.1") as client:
        res = client.get("/")
        assert res.status_code == 200
        assert 'data-history-auth-required="true"' in res.text
        assert 'data-docs-enabled="false"' in res.text
        assert re.search(r'<meta\s+name="history-auth-required"\s+content="true"', res.text)
        assert re.search(r'<meta\s+name="docs-enabled"\s+content="false"', res.text)
        assert "secret-admin-key" not in res.text
        assert "/docs" not in res.text
        assert client.get("/docs").status_code == 404


def test_spa_disabled_and_manifest_error_guards(tmp_path: Path, monkeypatch) -> None:
    disabled_app = create_app(
        Settings(
            app_env="development",
            database_path=tmp_path / "off.db",
            allowed_hosts=["127.0.0.1", "testserver"],
            enable_spa=False,
        )
    )
    with TestClient(disabled_app, base_url="http://127.0.0.1") as client:
        assert client.get("/").status_code == 404
        assert client.get("/app").status_code == 404

    missing_manifest = tmp_path / "missing" / "manifest.json"
    monkeypatch.setattr(web, "MANIFEST_PATH", missing_manifest)
    missing_app = create_app(
        Settings(
            app_env="development",
            database_path=tmp_path / "missing_manifest.db",
            allowed_hosts=["127.0.0.1", "testserver"],
            enable_spa=True,
        )
    )
    with TestClient(missing_app, base_url="http://127.0.0.1") as client:
        assert client.get("/").status_code == 503

    bad_manifest_dir = tmp_path / "bad_dist"
    (bad_manifest_dir / ".vite").mkdir(parents=True)
    bad_manifest = bad_manifest_dir / ".vite" / "manifest.json"
    bad_manifest.write_text(json.dumps({"other": {}}), encoding="utf-8")
    monkeypatch.setattr(web, "STATIC_DIST_DIR", bad_manifest_dir)
    monkeypatch.setattr(web, "MANIFEST_PATH", bad_manifest)
    web._load_spa_assets.cache_clear()
    with TestClient(missing_app, base_url="http://127.0.0.1") as client:
        assert client.get("/").status_code == 503

    bad_manifest.write_text(json.dumps({"index.html": {"file": "../escape.js"}}), encoding="utf-8")
    web._load_spa_assets.cache_clear()
    with TestClient(missing_app, base_url="http://127.0.0.1") as client:
        assert client.get("/").status_code == 503


def test_dev_hmr_csp_dual_condition(tmp_path: Path) -> None:
    # Relaxed HMR CSP applies only when BOTH app_env == "development" and vite_hmr_csp == True.
    dev_default = Settings(
        app_env="development",
        database_path=tmp_path / "dev_default.db",
        allowed_hosts=["127.0.0.1", "testserver"],
        vite_hmr_csp=False,
    )
    assert dev_default.dev_hmr_csp_enabled is False
    with TestClient(create_app(dev_default), base_url="http://127.0.0.1") as client:
        csp = client.get("/").headers["Content-Security-Policy"]
        assert "script-src 'self'" in csp
        assert "style-src 'self'" in csp
        assert "ws:" not in csp

    dev_hmr = Settings(
        app_env="development",
        database_path=tmp_path / "dev_hmr.db",
        allowed_hosts=["127.0.0.1", "testserver"],
        vite_hmr_csp=True,
    )
    assert dev_hmr.dev_hmr_csp_enabled is True
    with TestClient(create_app(dev_hmr), base_url="http://127.0.0.1") as client:
        csp = client.get("/").headers["Content-Security-Policy"]
        assert "ws://localhost:5173" in csp
        assert "ws://127.0.0.1:5173" in csp

    prod_with_flag = Settings(
        app_env="production",
        database_path=tmp_path / "prod_flag.db",
        api_keys=["prod-secret-key"],
        allowed_hosts=["127.0.0.1", "testserver"],
        vite_hmr_csp=True,
    )
    assert prod_with_flag.dev_hmr_csp_enabled is False
    with TestClient(create_app(prod_with_flag), base_url="http://127.0.0.1") as client:
        csp = client.get("/").headers["Content-Security-Policy"]
        assert "script-src 'self';" in csp
        assert "style-src 'self';" in csp
        assert "ws:" not in csp
