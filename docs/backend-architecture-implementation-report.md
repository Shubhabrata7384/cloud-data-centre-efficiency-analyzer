# Backend Architecture Implementation Report: Data Centre Efficiency Analyzer

**Report Path:** `docs/backend-architecture-implementation-report.md`  
**Implementation Date:** 2026-11-25  
**Repository:** `data-centre-efficiency-analyzer` (base commit `1106dd2` on `main`, uncommitted evolution)  
**Target Stack:** Python 3.14.4, FastAPI 0.165.0, Pydantic 2.14.4, `pydantic-settings` 2.16.3, Uvicorn 0.54.0, Jinja2 3.1.6, SQLite (`sqlite3`, WAL mode)

---

## 1. Executive Summary

The **Cloud-Based Data Centre Power Consumption and Efficiency Analyzer** backend has been evolved from a prototype three-layer FastAPI application into a **hardened, Decimal-first modular layered monolith** across Phases 0–4 while preserving single-node deployability and all existing user features.

Key outcomes verified during implementation:

- **End-to-End Decimal Pipeline:** Eliminated intermediate `float` round-trips, float subsystem pre-summation, premature 4-decimal IT rounding, and unhandled `decimal.InvalidOperation` HTTP `500` crashes. Enforced unit-scaled 1 Terawatt physical bounds (`1e12 W`, `1e9 kW`, `1e6 MW`), 50-digit `decimal.localcontext()` traps, unrounded-PUE efficiency classification, and largest-remainder percentage allocation (`IT + Cooling + Other = 100.00%`).
- **Repository & Non-Blocking Persistence:** Replaced direct `app/database/` procedural SQLite helpers with a PostgreSQL-ready `ConfigurationRepository` `Protocol`, `SqliteConfigurationRepository` using WAL mode, single connection-per-operation lifecycle with explicit rollback/closure, numbered transactional SQL migrations (`PRAGMA user_version = 2`), `CHECK` constraints, `TEXT` decimal persistence, pagination (`limit=1..200`, `offset >= 0`), hot SQLite backup/restore CLI, and threadpool-executed sync DB routes.
- **Production Security & Observability:** Added `pydantic-settings` typed config, unified `{detail, code, errors}` error envelopes, pure ASGI middleware (`RequestContextMiddleware`, `SecurityHeadersMiddleware`, `TrustedHostMiddleware`, 64 KiB `RequestBodyLimitMiddleware`, optional `RateLimitMiddleware`), constant-time API-key auth (`Authorization: Bearer` / `X-API-Key`), `/api/v1/` versioning with deprecated `/api/` aliases, structured JSON/text logging with `X-Request-ID`, production `/docs` hiding, and real write-probed readiness (`/health/ready`, `/health`).
- **Quality Gates & Verification:** `ruff check .` (0 errors), `ruff format --check .` (all files formatted), `mypy app` (0 errors across 36 files), `pip-audit -r requirements.lock` (0 known vulnerabilities), and all **71 automated tests** (including R-01 through R-15, Hypothesis property invariants, repository concurrency/migration tests, and Chromium Playwright E2E checks) pass with **93% overall branch+statement coverage** (`app/core/` 98.63%, `app/schemas/` 96.83%, `app/api/` 94.84%, `app/repository/` 92.59%).

### Reference Document Audit Note

Before modifying code, the repository and workspace were audited. Two reference documents existed on disk ([`docs/PROJECT_ANALYSIS_REPORT.md`](PROJECT_ANALYSIS_REPORT.md) and [`docs/backend-architecture-report.md`](backend-architecture-report.md)); no separate `Backend Architecture Plan` markdown file existed on disk, so the target architecture roadmap, regression matrix (R-01–R-15), and design decisions (D-2, D-4, R-07) were implemented directly from the prompt specification reconciled against those two verified reports. As observed prior to edits, `docs/viva_guide.md` was deleted in the working tree (`D docs/viva_guide.md`); that deletion was preserved, and [`README.md`](../README.md) was updated to remove the broken link.

---

## 2. Original Architecture and Limitations

The baseline codebase (`1106dd2`) separated routes (`app/api/routes.py`), schemas (`app/schemas.py`), pure math (`app/core/calculations.py`), recommendations (`app/services/recommendations.py`), and SQLite procedural functions (`app/database/db.py`, `app/database/models.py`), passing 31 baseline tests (`91%` statement coverage). Audit and Phase 0 reproduction confirmed 15 concrete defects/gaps:

1. **Numerical Crashes & Precision Loss:** `1e24+` / `1e308` inputs bypassed `math.isfinite` and raised unhandled `decimal.InvalidOperation` (`500` on `POST /api/calculate`); `resolve_it_equipment_power()` rounded IT loads to 4 decimals prematurely (`0.00004 MW` -> `0.0 -> 422`; `0.00006 MW` -> `0.0001 ->` false mismatch; `0.00046 MW` -> `PUE 1.60` vs `1.7391`); `_to_calculation_input()` summed IT subsystems in binary `float`; `classify_efficiency()` evaluated rounded PUE (`1000.04 / 1000` -> `Theoretical Ideal`); explanations displayed `1.00` for `1.004`; percentage shares summed to `99.99%`; omitted IT subsystems coerced to `0.0` triggering false dominant-consumer recommendations.
2. **Persistence & Concurrency Flaws:** `get_connection()` called `init_db()` on every request (opening two connections and leaving unclosed GC connections generating Python 3.14 `ResourceWarning`s); `async def` routes ran blocking `sqlite3` on the event loop; `sqlite3.Error` crashed with `500` instead of `503`; `GET /api/configurations` had no pagination; `/health` only checked `SELECT 1` and returned `200` on read-only DBs; SQLite ran in `DELETE` journal mode without migrations, `CHECK` constraints, indexes, or backup tooling.
3. **Security & Operational Gaps:** No authentication, rate limiting, `MAX_BODY_BYTES`, `TrustedHostMiddleware`, security headers/CSP, request IDs, or structured JSON logs; `/docs` stayed enabled in production; `index.html` had 7 inline `style=` attributes; `app.js` used IEEE-754 `total < itPower + cooling` (blocking `0.1 + 0.2 = 0.3`), lacked `finally` on Delete, and rendered `"Config A vs Config A"` on ties; `requirements.txt` mixed runtime/test packages without a lockfile.

---

## 3. Target Architecture

The target system preserves a **single deployable modular layered monolith** with strict inward-only dependencies:

- `app/api/` & `app/main.py` -> depend on `schemas/`, `services/`, `config.py`, `logging_config.py`. Never access `sqlite3` directly.
- `app/schemas/` -> depend on `core/` types (`PowerUnit`, `to_decimal`, `validate_power_bound`).
- `app/services/` -> coordinate `core/` domain logic and `repository/` `ConfigurationRepository` protocol.
- `app/core/` -> pure Python + stdlib `decimal`; zero imports from FastAPI, Pydantic, SQLite, or `repository/`.
- `app/repository/` -> database-specific implementation (`sqlite_repo.py`, SQL migrations, online backups); never imports API routes or request schemas.

```mermaid
flowchart LR
    Client["Browser / Programmatic Client"] -->|"HTTPS :443"| Nginx["Nginx Reverse Proxy (TLS, Limit Req, 64 KiB Cap, Basic Auth UI)"]
    Nginx -->|"HTTP 127.0.0.1:8000"| Uvicorn["Uvicorn ASGI (--workers 1 --proxy-headers)"]
    Uvicorn --> ReqCtx["RequestContextMiddleware (X-Request-ID, JSON/Text Logs)"]
    ReqCtx --> SecHdr["SecurityHeadersMiddleware (CSP, XFO, nosniff, HSTS)"]
    SecHdr --> TrustedHost["TrustedHostMiddleware"]
    TrustedHost --> BodyLim["RequestBodyLimitMiddleware (64 KiB Content-Length + Stream)"]
    BodyLim --> RateLim["RateLimitMiddleware (Optional In-Memory)"]
    RateLim --> Routers["FastAPI Routers (web, health, /api/v1, deprecated /api)"]
    Routers --> Auth["Auth & DI (app/api/deps.py)"]
    Routers --> Schemas["Pydantic v2 Decimal Schemas (app/schemas/)"]
    Schemas --> Services["Application Services (app/services/)"]
    Services --> Core["Pure Decimal Core (app/core/)"]
    Services --> RepoProto["ConfigurationRepository Protocol (app/repository/base.py)"]
    RepoProto --> SqliteRepo["SqliteConfigurationRepository (WAL, PRAGMA user_version)"]
    SqliteRepo --> SQLite[("SQLite DB (data/configurations.db)")]
```

---

## 4. Final Directory Structure

```text
data-centre-efficiency-analyzer/
├── .dockerignore
├── .env.example
├── .github/
│   └── workflows/
│       └── ci.yml
├── .gitignore
├── Dockerfile
├── README.md
├── docker-compose.yml
├── pyproject.toml
├── requirements-dev.lock
├── requirements-dev.txt
├── requirements.lock
├── requirements.txt
├── run.py
├── app/
│   ├── __init__.py
│   ├── config.py
│   ├── logging_config.py
│   ├── main.py
│   ├── api/
│   │   ├── __init__.py
│   │   ├── compat.py
│   │   ├── deps.py
│   │   ├── errors.py
│   │   ├── mappers.py
│   │   ├── middleware.py
│   │   ├── web.py
│   │   └── v1/
│   │       ├── __init__.py
│   │       ├── calculate.py
│   │       ├── compare.py
│   │       ├── configurations.py
│   │       └── health.py
│   ├── core/
│   │   ├── __init__.py
│   │   ├── calculations.py
│   │   ├── comparison.py
│   │   ├── exceptions.py
│   │   ├── numeric.py
│   │   ├── recommendations.py
│   │   └── units.py
│   ├── repository/
│   │   ├── __init__.py
│   │   ├── backup.py
│   │   ├── base.py
│   │   ├── errors.py
│   │   ├── sqlite_repo.py
│   │   └── migrations/
│   │       ├── 001_initial.sql
│   │       └── 002_constraints.sql
│   ├── schemas/
│   │   ├── __init__.py
│   │   ├── common.py
│   │   ├── requests.py
│   │   └── responses.py
│   ├── services/
│   │   ├── __init__.py
│   │   ├── efficiency_service.py
│   │   ├── history_service.py
│   │   └── recommendations.py
│   ├── static/
│   │   ├── assets/chart.umd.min.js
│   │   ├── css/styles.css
│   │   └── js/
│   │       ├── api.js
│   │       ├── app.js
│   │       ├── charts.js
│   │       └── validators.js
│   └── templates/
│       └── index.html
├── data/
│   └── configurations.db
├── deploy/
│   ├── backup-sqlite.sh
│   ├── data-centre-analyzer.service
│   └── nginx-data-centre-analyzer.conf
├── docs/
│   ├── PROJECT_ANALYSIS_REPORT.md
│   ├── architecture.md
│   ├── backend-architecture-implementation-report.md
│   ├── backend-architecture-report.md
│   └── deployment.md
└── tests/
    ├── api/
    │   ├── __init__.py
    │   └── test_security_and_v1.py
    ├── frontend/
    │   ├── package.json
    │   ├── test_browser_e2e.py
    │   └── validators.test.mjs
    ├── regression/
    │   ├── __init__.py
    │   └── test_regressions.py
    ├── repository/
    │   ├── __init__.py
    │   └── test_sqlite_repository.py
    ├── unit/
    │   ├── __init__.py
    │   └── test_numeric_properties.py
    ├── __init__.py
    ├── test_api.py
    ├── test_calculations.py
    └── test_validation.py
```

---

## 5. Module-by-Module Responsibilities

| Module | Primary Responsibility |
|---|---|
| `app/config.py` | `pydantic-settings` `Settings` class, env-snapshot `@lru_cache` (`get_settings()`), port `1..65535` validation, comma-list parsing, production API-key startup invariant. |
| `app/logging_config.py` | `RequestIDFilter`, `JsonLogFormatter` (prod), `TextLogFormatter` (dev), `request_id_ctx` `ContextVar`, `configure_logging()`. |
| `app/main.py` | `create_app(settings_override)` factory, `lifespan` repository startup initialization, middleware ordering, router registration, exception handlers. |
| `app/api/middleware.py` | Pure ASGI `RequestContextMiddleware`, `SecurityHeadersMiddleware`, `RequestBodyLimitMiddleware` (Content-Length + chunked), and `RateLimitMiddleware`. |
| `app/api/errors.py` | Unified `{detail, code, errors}` JSON error builder and FastAPI exception handlers (`401`, `403`, `404`, `413`, `422`, `429`, `500`, `503`). |
| `app/api/deps.py` | FastAPI DI providers (`get_app_settings`, `get_repository`, `get_history_service`) and constant-time API-key verification (`hmac.compare_digest`). |
| `app/api/web.py` | Serves `app/templates/index.html` with `docs_enabled` and `history_auth_required` template flags (zero secrets). |
| `app/api/v1/*` | Versioned REST routers: `calculate.py`, `compare.py`, `configurations.py` (sync `def` threadpool routes), `health.py` (`/health/live`, `/health/ready`, `/health`). |
| `app/api/compat.py` | Deprecated `/api/*` aliases preserving existing contract + `Deprecation: true` and `Link` headers. |
| `app/api/mappers.py` | Converts validated schemas <-> `CalculationInput`, `EvaluatedComparison`, and `ConfigurationRecord`. |
| `app/schemas/*` | `common.py` (`Decimal` coercion, `JsonDecimal`, `ErrorResponseSchema`), `requests.py` (1 TW physical bounds & cross-field Decimal validation), `responses.py`. |
| `app/core/exceptions.py` | `DomainValidationError(ValueError)` and `CalculationRangeError(DomainValidationError)`. |
| `app/core/units.py` | `PowerUnit` (`W`, `kW`, `MW`), `UNIT_MAX_POWER` (`1e12`, `1e9`, `1e6`), `validate_unit()`, `validate_power_bound()`. |
| `app/core/numeric.py` | 50-digit `decimal_context()` with explicit traps, `to_decimal()`, `quantize_decimal()`, `round_power/pue/percentage()`, `allocate_percentage_shares()`, `format_pue_for_display()`. |
| `app/core/calculations.py` | Decimal `CalculationInput`/`CalculationResult`, `resolve_it_equipment_power()`, unrounded `classify_efficiency()`, `calculate_power_metrics()`. |
| `app/core/comparison.py` | Decimal `ComparisonResult`, `compare_configurations()` with duplicate-name enforcement and `is_tie` detection. |
| `app/core/recommendations.py` | Pure rule-based recommendations handling tie outputs, Decimal dominant-IT percentages, and missing partial breakdown fields. |
| `app/services/*` | `efficiency_service.py` (single & comparison orchestration), `history_service.py` (persistence & readiness), `recommendations.py` (compatibility re-export). |
| `app/repository/*` | `base.py` (`ConfigurationRepository` `Protocol`), `errors.py`, `sqlite_repo.py` (WAL, migrations `001`/`002`, connection-per-op), `backup.py` (online backup/restore CLI). |

---

## 6. Request Lifecycle

```mermaid
sequenceDiagram
    participant Client as "Client / Browser"
    participant ASGI as "ASGI Middleware Stack"
    participant Auth as "API Key Auth (deps.py)"
    participant Route as "API v1 Route"
    participant Service as "Service + Core / Repo"

    Client->>ASGI: "HTTP Request (optional X-Request-ID)"
    ASGI->>ASGI: "Assign/Validate Request ID + Check Host + Check Body <= 64 KiB + Rate Limit"
    alt "Host Invalid / Body > 64 KiB / Rate Exceeded"
        ASGI-->>Client: "400 / 413 / 429 JSON + X-Request-ID + Security Headers"
    else "Passes Perimeter"
        ASGI->>Auth: "Verify Bearer / X-API-Key (if enabled)"
        alt "Missing/Invalid Key or Read-Only on Write"
            Auth-->>Client: "401 / 403 Unified Error Envelope"
        else "Authorized"
            Auth->>Route: "Validate Pydantic Decimal Schema (422 on error)"
            Route->>Service: "Execute async calc or threadpool def SQLite op"
            alt "RepositoryError / DomainValidationError"
                Service-->>Client: "503 / 422 Unified Error Envelope"
            else "Success"
                Service-->>Client: "200 / 201 JSON + X-Request-ID + Security Headers"
            end
        end
    end
```

---

## 7. Numeric Calculation Architecture

- **Guarded Context (`app/core/numeric.py`):** All arithmetic executes inside `decimal.localcontext()` configured with `prec = 50`, `ROUND_HALF_UP`, and explicit traps (`InvalidOperation`, `DivisionByZero`, `Overflow`). Any unexpected overflow or exponent > `100` raises `CalculationRangeError`, mapped cleanly to HTTP `422`.
- **Unit Physical Ceilings (`app/core/units.py`):** Enforces a uniform 1 Terawatt maximum per input (`W: 1e12`, `kW: 1e9`, `MW: 1e6`) with no arbitrary lower bound for positive IT power (`0.00004 MW` succeeds cleanly).
- **R-07 Resolution:** The planning note's example `1e13 + 0.0002 + 0.0002` exceeds `1e12` in every supported unit (`W`, `kW`, `MW`). Rather than bypassing physical validation, `1e13` is rejected with HTTP `422` (`CALCULATION_RANGE_ERROR`), and `test_r07_large_and_small_subsystems_no_precision_loss` verifies within-ceiling exact aggregation using `900000000000 W + 0.00006 W + 0.00006 W` (`900 GW + 0.12 mW <= 1 TW`), which loses `0.00012` in IEEE-754 float64 (`900000000000.0`) while remaining exact in `Decimal` (`900000000000.00012`).
- **Centralized Rounding & Classification:** `resolve_it_equipment_power()` performs zero rounding and preserves `None` for omitted IT subsystems (`R-10`). `calculate_power_metrics()` classifies efficiency against unrounded `raw_pue` (`1000.04 / 1000` -> `Very Efficient`, `R-05`), rounds output `CalculationResult` `Decimal` fields only after calculation (power `6 dp`, PUE `4 dp`, DCiE `2 dp`), allocates `it_share_percent + cooling_share_percent + other_share_percent = 100.00` via largest-remainder rounding (`R-08`), and dynamically extends explanation decimal precision when `1 < raw_pue < 1.005` (`1.004` displayed instead of `1.00`, `R-06`).

---

## 8. Schema and Validation Design

- `app/schemas/common.py` converts JSON numbers (`int`, `float`), `Decimal`, and trimmed numeric strings directly via `to_decimal()`, rejecting `bool`, `None`, empty strings, `NaN`, and `±Infinity` without `float()` round-trips for string/Decimal payloads.
- `PowerCalculationRequest` enforces `extra="forbid"`, validates all inputs against `UNIT_MAX_POWER[unit]`, checks optional breakdown consistency against `IT_BREAKDOWN_TOLERANCE = Decimal("0.0001")`, and verifies `total_facility_power >= resolved_it + cooling_power` in 50-digit `Decimal`.
- Response schemas use `JsonDecimal` (`Annotated[Decimal, PlainSerializer(float, return_type=float, when_used="json")]`) so Python service/test boundaries retain exact `Decimal` instances while HTTP JSON responses emit standard JSON numbers compatible with Chart.js and existing API consumers.

---

## 9. Service-Layer Design

- `app/services/efficiency_service.py`: Provides `evaluate_single_configuration()` and `evaluate_configuration_comparison()`, combining `core/calculations.py`, `core/comparison.py`, and `core/recommendations.py` into immutable `EvaluatedConfiguration` and `EvaluatedComparison` dataclasses.
- `app/services/history_service.py`: `HistoryService` depends solely on the `ConfigurationRepository` `Protocol` (`app/repository/base.py`) and coordinates server-side metric computation prior to storage, pagination, single-record fetch, deletion, and readiness probing (`check_readiness()`).

---

## 10. Repository Abstraction

`app/repository/base.py` defines `ConfigurationRepository(Protocol)` (`initialize`, `add`, `list`, `get`, `delete`, `ping`) alongside `ConfigurationCreate`, `ConfigurationRecord`, and `ConfigurationPage` dataclasses. `HistoryService` and API routes have zero imports of `sqlite3`. A future PostgreSQL adapter (Phase 5) can implement `ConfigurationRepository` using `psycopg` without altering routes, schemas, services, or domain modules.

---

## 11. SQLite Implementation and Migration Strategy

```mermaid
flowchart TD
    Startup["App Lifespan Startup"] --> CheckVer["Inspect PRAGMA user_version & sqlite_master"]
    CheckVer -->|"v0 + existing table"| Backup["Online Backup via sqlite3.Connection.backup()"]
    Backup --> SetV1["Set user_version = 1"]
    SetV1 --> Mig2["Apply 002_constraints.sql (TEXT Decimals, CHECKs, Index)"]
    CheckVer -->|"v0 fresh"| Mig1["Apply 001_initial.sql (v1)"] --> Mig2
    CheckVer -->|"v2"| WAL["Ensure PRAGMA journal_mode=WAL"]
    Mig2 --> WAL
    WAL --> Op["Per-Request _connect(): busy_timeout=5000, foreign_keys=ON, synchronous=NORMAL, commit/rollback/close"]
```

- **Decision D-2 (Decimal Persistence):** Power and metric columns are stored in `002_constraints.sql` as fixed-point `TEXT` strings (`format(val, "f")`) and converted back into `Decimal` in `_row_to_record()` without `REAL` duplicate columns. Trade-off: exact decimal fidelity for `0.1`, `0.00004`, and `900000000000.00012`, while SQL `CHECK` expressions use `CAST(col AS REAL)` for unit/sign sanity checks (avoiding `total >= it + cooling` in `REAL` so `0.1 + 0.2 = 0.3` does not trigger SQLite IEEE-754 false rejection).
- **Readiness Write Probe (`ping()`):** Executes `SELECT 1;` followed by `BEGIN IMMEDIATE; DELETE FROM configurations WHERE id = -1; ROLLBACK;`. Empirically verified in WAL mode to fail immediately (`OperationalError: attempt to write a readonly database`) when the DB file is `0o444`, unlike `BEGIN IMMEDIATE; ROLLBACK;` alone which only touched `-shm`.
- **Non-Blocking Execution:** All repository HTTP routes (`/api/v1/configurations*`, `/api/configurations*`, `/health/ready`, `/health`) are synchronous `def` endpoints executed by FastAPI in AnyIO's threadpool.

---

## 12. Security Architecture

- **Error Uniformity (`app/api/errors.py`):** All 4xx/5xx JSON responses share `{"detail": str, "code": str, "errors": [{"field", "message"}]}`. Uses integer `422` (`HTTP_422_UNPROCESSABLE`) for Starlette version compatibility.
- **Body Size Caps (`RequestBodyLimitMiddleware`):** Enforces `MAX_BODY_BYTES=65536` (64 KiB) via both `Content-Length` pre-checks and streamed chunk accounting (`_BodyTooLargeError(BaseException)` so FastAPI's internal `except Exception:` body parser does not mask `413` as `400`).
- **Headers & Strict CSP (`SecurityHeadersMiddleware`):** Emits `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, strict same-origin CSP (`default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'`), and `Strict-Transport-Security` solely when operating over HTTPS (`scheme == "https"` or trusted `X-Forwarded-Proto: https`). All 7 HTML inline `style=` attributes in `index.html` were moved to `styles.css`.
- **Host & Proxy Hardening:** `TrustedHostMiddleware` enforces `ALLOWED_HOSTS`; Uvicorn proxy header trust is scoped to `TRUSTED_PROXIES` (`127.0.0.1` by default). CORS remains disabled for the same-origin architecture.
- **Docs Hiding:** `/docs`, `/redoc`, and `/openapi.json` return `404` when `APP_ENV=production` unless `ENABLE_DOCS=true`.

---

## 13. Authentication Flow (Decision D-4)

- **Programmatic Clients:** History routes enforce `API_KEYS` (and optional `READONLY_API_KEYS` yielding `403` on writes) in production by default via `X-API-Key` or `Authorization: Bearer <key>`, verified with non-short-circuiting `hmac.compare_digest`. `REQUIRE_AUTH_FOR_COMPUTE=true` optionally protects `/calculate` and `/compare`. Production startup fails fast if auth is enabled with empty `API_KEYS`.
- **Dashboard Flow (D-4 Resolution):** Backend API keys are never placed into templates, JS, cookies, or browser storage. In production, the dashboard detects `history_auth_required` (`data-history-auth-required="true"` / `/health/ready` / `401`) and cleanly disables browser history UI mutations while keeping calculation and comparison functional. For interactive operator access in production, [`deploy/nginx-data-centre-analyzer.conf`](../deploy/nginx-data-centre-analyzer.conf) provides optional HTTP Basic Auth on `location /` while setting `auth_basic off;` on `location /api/` so programmatic API-key headers pass through cleanly.

---

## 14. Logging and Observability

- `app/logging_config.py` configures structured single-line JSON logs (`timestamp`, `level`, `logger`, `message`, `request_id`, `method`, `path`, `status_code`, `duration_ms`, `client_ip`, `exception`) when `APP_ENV=production` (or `LOG_FORMAT=json`) and readable text logs in development.
- `RequestContextMiddleware` validates or generates `X-Request-ID`, binds `request_id_ctx`, and attaches `X-Request-ID` to every response—including `400` host errors, `413`, `429`, and `500` unhandled errors (via `request.state.request_id` in `unhandled_exception_handler`).
- [`deploy/data-centre-analyzer.service`](../deploy/data-centre-analyzer.service) passes `--log-level ${LOG_LEVEL}` and `--proxy-headers` and uses `EnvironmentFile=-.../.env` so a missing `.env` does not abort startup.

---

## 15. API Versioning and Compatibility

- Primary JSON endpoints moved under `/api/v1/` (`/api/v1/calculate`, `/api/v1/compare`, `/api/v1/configurations`, `/api/v1/configurations/{config_id}`). `POST /api/v1/configurations` returns HTTP `201` with `Location: /api/v1/configurations/{id}`; `GET /api/v1/configurations` returns `{enabled, items, total, limit, offset}` (`limit` 1..200, default 50; `offset >= 0`).
- Legacy `/api/*` endpoints remain active in `app/api/compat.py` as deprecated aliases emitting `Deprecation: true` and `Link: </api/v1/...>; rel="successor-version"`, preserving the legacy `GET /api/configurations` `{enabled, count, configurations}` shape while enforcing `limit`/`offset` validation (`422` on `?limit=500`).
- Frontend `app/static/js/api.js` now targets `/api/v1/*` and `/health/ready`.

---

## 16. Docker and CI/CD Implementation

- **Containerization:** [`Dockerfile`](../Dockerfile) builds from `python:3.14-slim`, installs strictly runtime dependencies from `requirements.lock`, runs as non-root `appuser`, mounts `/app/data`, probes `/health/live`, and launches single-worker Uvicorn. [`.dockerignore`](../.dockerignore) excludes `.venv`, `.git`, `tests/`, `docs/`, and local DB files. [`docker-compose.yml`](../docker-compose.yml) attaches a persistent `sqlite_data` volume.
- **CI Workflow ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)):** Runs `ruff check .`, `ruff format --check .`, `mypy app`, `pytest` with per-layer branch+statement coverage gates (`core >= 95%`, `schemas >= 90%`, `api >= 90%`, `repository >= 90%`), `pip-audit -r requirements.lock`, Vitest (`tests/frontend/`), and Chromium Playwright E2E tests.

---

## 17. Testing Strategy and Results

| Suite | Scope | Executed Result |
|---|---|---|
| `tests/regression/test_regressions.py` | Mandatory regression scenarios `R-01` through `R-14` (270+ assertions / 16 test cases) | **16/16 PASSED** (no remaining `xfail`s) |
| `tests/unit/test_numeric_properties.py` | Hypothesis property invariants (`120` + `60` examples), 1 TW ceilings, Decimal edge cases, tie recommendations | **9/9 PASSED** |
| `tests/repository/test_sqlite_repository.py` | Fresh + legacy unversioned + v1 migrations, WAL, CHECK constraints, pagination, 24-thread concurrent writes, backup/restore CLI, readonly `ping()` | **6/6 PASSED** |
| `tests/api/test_security_and_v1.py` | `/api/v1/*`, `/api/*` deprecation headers, `Bearer`/`X-API-Key` auth (`401`/`403`), prod startup key guard, security headers/CSP/HSTS, streamed `413`, rate limit `429`, `dependency_overrides`, `500` request ID, JSON logs | **8/8 PASSED** |
| `tests/frontend/test_browser_e2e.py` | Live Uvicorn + Chromium Playwright E2E: dashboard smoke, zero console/CSP errors, `R-15` (`0.1 + 0.2 = 0.3 MW`), partial IT breakdown, delete `finally` recovery, comparison tie, accessibility semantics | **3/3 PASSED** |
| `tests/test_calculations.py`, `test_validation.py`, `test_api.py` | Core specification, validation invariants, and legacy `/api/*` compatibility | **29/29 PASSED** (excluding none; all original 31 test items pass) |
| **Total `pytest` Run** | Full backend + browser E2E suite | **71 passed in 9.59s** |
| `ruff check .` & `ruff format --check .` | Lint & formatting across `app/` and `tests/` | **Passed (0 errors, 55 files formatted)** |
| `mypy app` | Strict static type checking (`strict = true`) | **Passed (0 issues in 36 files)** |
| `pip-audit -r requirements.lock` | Runtime supply-chain CVE scan | **Passed (No known vulnerabilities found)** |

---

## 18. Coverage Results

Measured via `.venv/bin/pytest --cov=app --cov-report=term-missing --cov-report=json:coverage.json -v` (`branch = true`):

| Layer | Covered / Total Statements | Achieved Coverage | Required Minimum | Status |
|---|---:|---:|---:|---|
| `app/core/` | 359 / 364 | **98.63%** | 95.0% | **Met** |
| `app/schemas/` | 122 / 126 | **96.83%** | 90.0% | **Met** |
| `app/api/` | 478 / 504 | **94.84%** | 90.0% | **Met** |
| `app/repository/` | 250 / 270 | **92.59%** | 90.0% | **Met** |
| **Total `app/`** | **1536 stmts (75 miss, 414 branches)** | **93%** | — | **Verified** |

Baseline before refactoring was `91%` overall (`85%` in `app/core/calculations.py`, `86%` in `app/database/models.py`, `84%` in `app/config.py`).

---

## 19. Deployment Architecture

```mermaid
flowchart TB
    Users["Users / Evaluators (HTTPS :443)"] -->|"TLS 1.2/1.3 (Let's Encrypt or ALB+ACM)"| Nginx["Nginx Reverse Proxy (Basic Auth UI, Rate Limit, 64 KiB Cap)"]
    Nginx -->|"Loopback HTTP 127.0.0.1:8000"| Systemd["systemd / Docker (Uvicorn --workers 1)"]
    Systemd --> App["FastAPI Monolith (API Keys, Decimal Core, Health Probes)"]
    App --> SQLite[("EBS / Docker Volume SQLite WAL (data/configurations.db)")]
    SQLite -->|"deploy/backup-sqlite.sh (sqlite3.backup)"| S3["Amazon S3 (AES-256) / EBS Snapshots"]
    Systemd -->|"Structured JSON Logs"| Logs["journald / CloudWatch Agent"]
```

---

## 20. Before-versus-After Comparison

| Dimension | Before (`1106dd2`) | After Refactoring |
|---|---|---|
| **Numeric Pipeline** | Mixed `float`/`Decimal`, premature 4-dp IT rounding, `1e308` -> `500` | Pure 50-digit `Decimal` end to end, 1 TW bounds, guarded traps (`422`) |
| **Classification & Shares** | Post-rounding tier (`1.00004` -> Ideal), independent share rounding (`99.99%`) | Unrounded `raw_pue` classification, largest-remainder `100.00%` shares |
| **Partial IT & Ties** | Omitted IT coerced to `0.0`; `"A vs A"` on ties | Omitted IT stays `null`; explicit `is_tie` flag & clean tie summary |
| **Persistence** | Procedural `sqlite3`, repeated `init_db()`, `async def` blocking, `DELETE` mode, no migrations/pagination | `ConfigurationRepository` `Protocol`, WAL mode, `001`/`002` SQL migrations, `TEXT` decimals, `CHECK` constraints, paginated `def` routes, hot backup CLI |
| **Health Probes** | `/health` `SELECT 1` returning `200` on degraded DB | `/health/live`, `/health/ready`, `/health` with real write probe (`503` on failure) |
| **Security & Config** | No auth, no body cap, no headers/CSP, `/docs` always open, `os.getenv` | `pydantic-settings`, API keys (`Bearer`/`X-API-Key`), 64 KiB ASGI+Nginx cap, CSP/headers, `TrustedHostMiddleware`, prod `/docs` disabled |
| **Observability** | No app logging setup, no request IDs | Structured JSON/text logs, `X-Request-ID` on all responses incl. `500` |
| **API & Packaging** | Unversioned `/api/*`, mixed `requirements.txt` | `/api/v1/*` + deprecated `/api/*` aliases, locked `requirements*.lock`, Docker, CI |

---

## 21. Known Limitations

The following items could **not** be executed directly in this local workstation environment because the corresponding host binaries are not installed (`docker`, `docker-compose`, `node`, `npm`, `npx`, `nginx`):

1. **Docker Build/Compose Runtime:** `Dockerfile`, `.dockerignore`, and `docker-compose.yml` were authored and inspected, but `docker compose up --build` could not be executed locally because `docker` is not installed on the host.
2. **Vitest CLI & `@axe-core` CLI:** `tests/frontend/package.json` and `tests/frontend/validators.test.mjs` were written for CI execution; Node.js/`npm` are not installed on the host, so Vitest was not executed locally (the browser UI behavior and accessibility semantics were verified live using Python Playwright + Chromium instead, without an automated `axe-core` script injection).
3. **Nginx Syntax (`nginx -t`) & Live Rate Limit (`429`):** `deploy/nginx-data-centre-analyzer.conf` was updated and reviewed, but `nginx -t` was not executed locally (`nginx` not installed). Application-level `429` rate-limit behavior was verified via `RateLimitMiddleware` integration tests.
4. **Live AWS & TLS Execution:** Per safety rules, no live AWS EC2, S3, ACM, or Let's Encrypt certificate provisioning was performed; [`deploy/backup-sqlite.sh`](../deploy/backup-sqlite.sh) S3 upload was not run against AWS, though local `backup_database` and `restore_database` round-trips were verified in `pytest`.

---

## 22. Deferred Phase 5 Features

In accordance with scope constraints, the following future capabilities remain deferred:
- PostgreSQL repository adapter (`psycopg` / `asyncpg`) and Alembic migrations (repository boundary is prepared).
- Multi-worker / multi-node horizontal scaling and Amazon RDS migration.
- Time-based energy calculations (`kWh`/`MWh`), cross-unit normalization (`kW` vs `MW` comparison), tariff cost, and carbon-emission ($\text{CO}_2$) estimation.
- CSV/PDF report exports, Prometheus `/metrics`, and general S3 report archival.

---

## 23. Final Implementation Status

- **Phases 0–4 Implementation:** **Completed** across backend domain, schemas, services, repository/migrations, security/auth/logging, API v1 + compatibility, frontend compatibility/accessibility, locked dependencies, CI workflow, Docker config, and documentation.
- **Database Safety:** Original `data/configurations.db` (`0` rows, `user_version=0`) was backed up and verified (`data/configurations.db.pre_refactor.bak`, integrity `ok`) and left intact; migration from a copy of `data/configurations.db` to schema `v2` (`WAL` mode) was verified in isolation.
- **Quality & Regression Status:** **71/71 pytest tests passing (incl. R-01–R-15), 0 ruff lint/format errors, 0 mypy strict errors, 0 pip-audit CVEs, all layer coverage targets exceeded.**
