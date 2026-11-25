"""Web UI routes serving the built React Single Page Application with SRI."""

import base64
import hashlib
import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.templating import Jinja2Templates

from app.api.deps import get_app_settings
from app.config import Settings

TEMPLATES_DIR = Path(__file__).resolve().parent.parent / "templates"
STATIC_DIST_DIR = Path(__file__).resolve().parent.parent / "static" / "dist"
MANIFEST_PATH = STATIC_DIST_DIR / ".vite" / "manifest.json"
templates = Jinja2Templates(directory=str(TEMPLATES_DIR))

web_router = APIRouter()


@dataclass(frozen=True, slots=True)
class SpaAssets:
    """Resolved Vite build asset paths and Subresource Integrity hashes."""

    entry_js: str
    css_files: tuple[str, ...]
    preload_js: tuple[str, ...]
    integrity: dict[str, str]


def _compute_sri_sha384(relative_asset_path: str) -> str:
    """Compute base64-encoded SHA-384 integrity hash for a file inside static/dist."""
    dist_root = STATIC_DIST_DIR.resolve()
    asset_file = (dist_root / relative_asset_path).resolve()
    if not asset_file.is_relative_to(dist_root) or not asset_file.is_file():
        raise HTTPException(status_code=503, detail="Built frontend asset is missing or invalid.")
    digest = hashlib.sha384(asset_file.read_bytes()).digest()
    encoded = base64.b64encode(digest).decode("ascii")
    return f"sha384-{encoded}"


@lru_cache(maxsize=4)
def _load_spa_assets(manifest_path_str: str, mtime_ns: int) -> SpaAssets:
    """Parse Vite manifest.json (keyed by file mtime) and compute SRI hashes."""
    del mtime_ns
    manifest_data: dict[str, Any] = json.loads(Path(manifest_path_str).read_text(encoding="utf-8"))
    entry = manifest_data.get("index.html")
    if not isinstance(entry, dict) or not isinstance(entry.get("file"), str):
        raise HTTPException(
            status_code=503, detail="Frontend manifest entry 'index.html' is invalid."
        )

    rel_entry = entry["file"]
    entry_url = f"/static/dist/{rel_entry}"
    integrity: dict[str, str] = {entry_url: _compute_sri_sha384(rel_entry)}

    css_urls: list[str] = []
    seen_css: set[str] = set()
    for rel_css in entry.get("css", []):
        if isinstance(rel_css, str):
            url = f"/static/dist/{rel_css}"
            if url not in seen_css:
                seen_css.add(url)
                css_urls.append(url)
                integrity[url] = _compute_sri_sha384(rel_css)

    preload_urls: list[str] = []
    for imp_key in entry.get("imports", []):
        chunk = manifest_data.get(imp_key)
        if isinstance(chunk, dict) and isinstance(chunk.get("file"), str):
            rel_imp = chunk["file"]
            url = f"/static/dist/{rel_imp}"
            preload_urls.append(url)
            integrity[url] = _compute_sri_sha384(rel_imp)
            for rel_chunk_css in chunk.get("css", []):
                if isinstance(rel_chunk_css, str):
                    chunk_css_url = f"/static/dist/{rel_chunk_css}"
                    if chunk_css_url not in seen_css:
                        seen_css.add(chunk_css_url)
                        css_urls.append(chunk_css_url)
                        integrity[chunk_css_url] = _compute_sri_sha384(rel_chunk_css)

    return SpaAssets(
        entry_js=entry_url,
        css_files=tuple(css_urls),
        preload_js=tuple(preload_urls),
        integrity=integrity,
    )


def _get_spa_assets() -> SpaAssets:
    """Locate the built Vite manifest and return cached asset descriptors + SRI hashes."""
    if not MANIFEST_PATH.is_file():
        raise HTTPException(
            status_code=503,
            detail="React SPA build artifacts are missing. Run frontend build first.",
        )
    stat = MANIFEST_PATH.stat()
    return _load_spa_assets(str(MANIFEST_PATH), stat.st_mtime_ns)


def _render_spa(request: Request, settings: Settings, *, base_path: str) -> HTMLResponse:
    """Render the CSP-compliant React SPA HTML shell with non-secret metadata."""
    assets = _get_spa_assets()
    response = templates.TemplateResponse(
        request=request,
        name="index.html",
        context={
            "app_name": settings.app_name,
            "app_version": settings.app_version,
            "build_id": settings.build_id,
            "base_path": base_path,
            "docs_enabled": settings.docs_enabled,
            "history_auth_required": settings.history_auth_required,
            "entry_js": assets.entry_js,
            "css_files": assets.css_files,
            "preload_js": assets.preload_js,
            "integrity": assets.integrity,
        },
    )
    response.headers["Cache-Control"] = "no-store"
    return response


@web_router.get("/", response_class=HTMLResponse, include_in_schema=False)
@web_router.get("/compare", response_class=HTMLResponse, include_in_schema=False)
@web_router.get("/history", response_class=HTMLResponse, include_in_schema=False)
@web_router.get("/settings", response_class=HTMLResponse, include_in_schema=False)
async def serve_root_spa(
    request: Request,
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> Response:
    """Serve the React SPA at root routes, or redirect to /app when cutover is disabled."""
    if not settings.enable_spa:
        raise HTTPException(status_code=404, detail="SPA frontend is disabled.")
    if not settings.serve_spa_at_root:
        query = f"?{request.url.query}" if request.url.query else ""
        return RedirectResponse(url=f"/app{query}", status_code=307)
    return _render_spa(request, settings, base_path="/")


@web_router.get("/app", response_class=HTMLResponse, include_in_schema=False)
@web_router.get("/app/{full_path:path}", response_class=HTMLResponse, include_in_schema=False)
async def serve_spa_preview(
    request: Request,
    settings: Annotated[Settings, Depends(get_app_settings)],
    full_path: str = "",
) -> Response:
    """Serve the SPA at /app when rollback flag is active, otherwise redirect to root."""
    if not settings.enable_spa:
        raise HTTPException(status_code=404, detail="SPA frontend is disabled.")
    if settings.serve_spa_at_root:
        cleaned = full_path.lstrip("/")
        target = f"/{cleaned}" if cleaned else "/"
        if request.url.query:
            target = f"{target}?{request.url.query}"
        return RedirectResponse(url=target, status_code=307)
    return _render_spa(request, settings, base_path="/app")
