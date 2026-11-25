# System Architecture

## 1. Architectural Overview

The **Cloud-Based Data Centre Power Consumption and Efficiency Analyzer** is implemented as a **hardened modular layered monolith** inside one deployable FastAPI application with strict layer boundaries:

1. **API & Middleware Layer (`app/api/`, `app/main.py`):** Pure ASGI middleware (`RequestContextMiddleware`, `SecurityHeadersMiddleware`, `TrustedHostMiddleware`, `RequestBodyLimitMiddleware`, `RateLimitMiddleware`), constant-time API-key authentication (`app/api/deps.py`), unified error envelope handlers (`app/api/errors.py`), SPA entry routes with SHA-384 SRI (`app/api/web.py`), versioned endpoints (`app/api/v1/`), and deprecated `/api/` aliases (`app/api/compat.py`).
2. **Schema & Validation Layer (`app/schemas/`):** Pydantic v2 request/response contracts converting JSON numbers and numeric strings directly to `decimal.Decimal` (`JsonDecimal` for JSON numeric responses), enforcing physical bounds and cross-field invariants.
3. **Application Service Layer (`app/services/`):** Coordinates domain calculations (`efficiency_service.py`) and persistence operations (`history_service.py`) without containing raw SQL or HTTP logic.
4. **Pure Domain Core (`app/core/`):** Zero dependencies on FastAPI, Pydantic, or SQLite. Encapsulates guarded 50-digit `Decimal` math (`numeric.py`), unit limits (`units.py`), PUE/DCiE engine (`calculations.py`), tie-aware comparisons (`comparison.py`), domain exceptions (`exceptions.py`), and deterministic recommendations (`recommendations.py`).
5. **Repository & Persistence Layer (`app/repository/`):** Defines `ConfigurationRepository` `Protocol` (`base.py`), `SqliteConfigurationRepository` (`sqlite_repo.py`) with WAL mode, numbered SQL migrations (`migrations/`), connection-per-operation cleanup, and verified online SQLite backup/restore utilities (`backup.py`).
6. **Presentation Layer (`frontend/`, `app/templates/index.html`, `app/static/dist/`):** Vite 6 built React 19 + TypeScript (strict) + Tailwind CSS v4 (custom UI primitives without heavy third-party widget libraries) + React Hook Form + `zod/mini` (with `jitless: true`) + TanStack Query v5 + `decimal.js` + lazy-loaded Chart.js v4 SPA served as static assets from `/static/dist/` with strict CSP (`default-src 'self'`), `no-store` HTML caching, dynamic manifest SHA-384 SRI, `<meta name="history-auth-required">` / `<meta name="docs-enabled">` discovery, and volatile in-memory session API-key unlocking (`AuthDialog`).

---

## 2. Backend Architecture Diagram

```mermaid
flowchart LR
    Browser["Browser / API Clients"] -->|"HTTPS :443"| Nginx["Nginx Reverse Proxy (TLS, Rate Limit, 64 KiB Cap)"]
    Nginx -->|"HTTP 127.0.0.1:8000"| Uvicorn["Uvicorn ASGI (--workers 1 --proxy-headers)"]
    Uvicorn --> MW["ASGI Middleware (RequestID, SecurityHeaders/CSP, TrustedHost, BodyLimit, RateLimit)"]
    MW --> Routes["FastAPI Routers (web, health, /api/v1, deprecated /api)"]
    Routes --> Auth["Auth & DI (app/api/deps.py)"]
    Routes --> Schemas["Pydantic v2 Decimal Schemas (app/schemas/)"]
    Schemas --> Services["Application Services (app/services/)"]
    Services --> Core["Pure Decimal Core (app/core/)"]
    Services --> Repo["ConfigurationRepository Protocol (app/repository/base.py)"]
    Repo --> SqliteRepo["SqliteConfigurationRepository (WAL + Migrations)"]
    SqliteRepo --> SQLite[("SQLite DB (data/configurations.db)")]
```

---

## 3. Request Lifecycle & Concurrency Model

1. **Inbound Request:** `RequestContextMiddleware` assigns or sanitizes `X-Request-ID`, binds it into `request_id_ctx`, and measures latency.
2. **Perimeter Guards:** `SecurityHeadersMiddleware` injects security headers and CSP; `TrustedHostMiddleware` enforces `ALLOWED_HOSTS`; `RequestBodyLimitMiddleware` caps both declared `Content-Length` and chunked bodies at `64 KiB` (`413`); `RateLimitMiddleware` optionally throttles requests (`429`).
3. **Authentication & Validation:** Endpoints check `X-API-Key` / `Authorization: Bearer` via constant-time `hmac.compare_digest` when enabled, and parse JSON payloads into exact `Decimal` request models (`422` on violations).
4. **Execution Threading:** Pure CPU routes (`/api/v1/calculate`, `/api/v1/compare`) run as `async def`, while synchronous SQLite endpoints (`/health/ready`, `/api/v1/configurations*`) run as regular `def` handlers so FastAPI executes them in AnyIO's worker threadpool without blocking the asyncio event loop.
5. **Error Normalization:** Validation, domain, repository (`503`), auth (`401`/`403`), rate limit (`429`), payload size (`413`), and unexpected `500` errors all serialize into `{"detail": ..., "code": ..., "errors": [...]}` with `X-Request-ID`.

---

## 4. Database Schema & Versioned Migrations

SQLite persistence uses `PRAGMA user_version` with automatic pre-migration backups (`sqlite3.Connection.backup()`):

- `001_initial.sql` (`user_version = 1`): Baseline 18-column `configurations` table.
- `002_constraints.sql` (`user_version = 2`): Rebuilds `configurations` storing exact rounded decimal strings (`TEXT`) for power/metric columns, adds `CHECK` constraints (`unit IN ('kW', 'MW', 'W')`, positive IT power, non-negative cooling/other power, `pue >= 1.0`, valid `efficiency_tier`), and creates `idx_configurations_created_at` on `created_at`.
- Connection settings: `PRAGMA journal_mode=WAL` (applied once at initialization), `PRAGMA busy_timeout=5000`, `PRAGMA foreign_keys=ON`, `PRAGMA synchronous=NORMAL` (applied per connection with explicit commit/rollback/close).

```sql
CREATE TABLE configurations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    configuration_name TEXT NOT NULL CHECK (length(trim(configuration_name)) > 0),
    unit TEXT NOT NULL DEFAULT 'kW' CHECK (unit IN ('kW', 'MW', 'W')),
    servers_power TEXT CHECK (servers_power IS NULL OR CAST(servers_power AS REAL) >= 0.0),
    storage_power TEXT CHECK (storage_power IS NULL OR CAST(storage_power AS REAL) >= 0.0),
    networking_power TEXT CHECK (networking_power IS NULL OR CAST(networking_power AS REAL) >= 0.0),
    it_equipment_power TEXT NOT NULL CHECK (CAST(it_equipment_power AS REAL) > 0.0),
    cooling_power TEXT NOT NULL CHECK (CAST(cooling_power AS REAL) >= 0.0),
    total_facility_power TEXT NOT NULL CHECK (CAST(total_facility_power AS REAL) > 0.0),
    other_facility_power TEXT NOT NULL CHECK (CAST(other_facility_power AS REAL) >= 0.0),
    pue TEXT NOT NULL CHECK (CAST(pue AS REAL) >= 1.0),
    dcie TEXT NOT NULL CHECK (CAST(dcie AS REAL) >= 0.0 AND CAST(dcie AS REAL) <= 100.0),
    it_share_percent TEXT NOT NULL CHECK (CAST(it_share_percent AS REAL) >= 0.0 AND CAST(it_share_percent AS REAL) <= 100.0),
    cooling_share_percent TEXT NOT NULL CHECK (CAST(cooling_share_percent AS REAL) >= 0.0 AND CAST(cooling_share_percent AS REAL) <= 100.0),
    other_share_percent TEXT NOT NULL CHECK (CAST(other_share_percent AS REAL) >= 0.0 AND CAST(other_share_percent AS REAL) <= 100.0),
    efficiency_tier TEXT NOT NULL CHECK (efficiency_tier IN ('ideal', 'very_efficient', 'efficient', 'moderate', 'inefficient')),
    efficiency_status TEXT NOT NULL CHECK (length(trim(efficiency_status)) > 0),
    created_at TEXT NOT NULL CHECK (length(trim(created_at)) > 0)
);
CREATE INDEX IF NOT EXISTS idx_configurations_created_at ON configurations (created_at);
```
