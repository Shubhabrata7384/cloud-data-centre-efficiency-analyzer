# Backend Architecture Analysis Report: Data Centre Efficiency Analyzer

**Report Path:** `docs/backend-architecture-report.md`  
**Audit Date:** 2026-11-25  
**Repository:** `data-centre-efficiency-analyzer` (`origin`: `https://github.com/ranitadhikari2023/cloud-data-centre-efficiency-analyzer.git`)  
**Git Branch / HEAD Commit:** `main` @ `1106dd21814a4825ac13460be8ef265b9bcca880` (`feat: initial implementation of data centre efficiency analyzer`)  
**Audit Posture:** Strictly read-only repository inspection and isolated temporary-database verification. No application source code, runtime configurations, dependencies, existing database rows, or AWS resources were altered.

---

## 1. Executive Summary

The **Cloud-Based Data Centre Power Consumption and Efficiency Analyzer** is a lightweight, single-node **modular layered monolith** built on **Python 3.14.4**, **FastAPI 0.165.0**, **Pydantic 2.14.4**, **Uvicorn 0.54.0**, **Jinja2 3.1.6**, and Python's standard-library **`sqlite3`**. It serves a browser-based single-page dashboard (`GET /`) alongside JSON REST APIs for instantaneous data centre power analysis (**PUE**, **DCiE**, and **Other Facility Power**), multi-configuration comparison, rule-based efficiency recommendations, and optional SQLite configuration history persistence.

The backend exhibits several strong engineering foundations for its scope: clean module separation between HTTP routing (`app/api/routes.py`), schema contracts (`app/schemas.py`), pure domain calculations (`app/core/calculations.py`), rule-based advice (`app/services/recommendations.py`), and database persistence (`app/database/`); server-side enforcement of physical invariants and prohibition of client-supplied PUE/DCiE overrides (`extra="forbid"`); parameterized SQLite queries; and a passing **31-test** `pytest` suite (`31 passed, 1 warning in 0.49s`).

However, deep code inspection and safe runtime reproduction verified **13 confirmed defects, architectural gaps, and production-readiness limitations**, alongside additional subtle precision and operational issues:

1. **Critical / High Numerical & Correctness Defects:**
   - **Unhandled `decimal.InvalidOperation` (HTTP `500`):** Finite numeric inputs `>= 1e24` (e.g., `total_facility_power = 1e24` or `1e308` with `it_equipment_power = 1`) bypass Pydantic's `math.isfinite` guard and crash `_round_decimal()` (`app/core/calculations.py:96`) under Python's 28-digit default `Decimal` context.
   - **Premature Rounding of IT Equipment Power:** `resolve_it_equipment_power()` (`app/core/calculations.py:155, 184-189`) rounds resolved IT inputs to 4 decimals (`0.0001`) before core calculations. Valid sub-`0.0001 MW` inputs fail (`0.00004 MW -> 0.0 -> 422`; `0.00006 MW -> 0.0001 MW -> false Total < IT + Cooling error`) or lose accuracy (`0.00046 MW -> 0.0005 MW`, yielding `PUE 1.60` instead of `1.7391`).
   - **Float Pre-Summation Precision Mismatch (`app/api/routes.py:45-51`):** `_to_calculation_input()` sums IT subsystems in binary `float`, causing valid large-scale combinations such as `servers_power=1e13, storage_power=0.0002, networking_power=0.0002` to pass `PowerCalculationRequest` (`Decimal`) and subsequently fail `resolve_it_equipment_power()` (`422`).
   - **Near-Ideal Tier Misclassification:** `calculate_power_metrics()` (`app/core/calculations.py:238, 245`) rounds `pue_dec` to 4 decimals before calling `classify_efficiency(pue)`, misclassifying `1000.04 / 1000` (`1.00004 -> 1.0`) as `"Theoretical Ideal"`.
   - **Frontend/Backend Validation Drift:** `app/static/js/app.js:199, 767` validates `total < itPower + cooling` in IEEE-754 `Number` (`0.1 + 0.2 === 0.30000000000000004`), rejecting valid inputs that backend `Decimal` explicitly supports, and mandates all three IT breakdown fields even though backend schemas allow partial omission.

2. **Database, Concurrency & Reliability Weaknesses:**
   - Synchronous blocking `sqlite3` calls execute directly inside `async def` FastAPI routes (`health_check`, `get_configurations`, `save_configuration`, `remove_configuration`), stalling the single asyncio event loop.
   - `get_connection()` (`app/database/db.py:43`) invokes `init_db()` on every single DB operation, opening two connections per request (with `init_db` failing to call `conn.close()` explicitly) and running `CREATE TABLE IF NOT EXISTS` repeatedly.
   - CRUD routes lack `try/except sqlite3.Error` handling (surfacing lock/IO/permission errors as HTTP `500`), `GET /api/configurations` performs unbounded `SELECT *` queries without pagination, SQLite runs in default `DELETE` journal mode without migrations or backup tooling, and `GET /health` returns HTTP `200` on degraded DB status while `check_db_health()` fails to verify actual writability.

3. **Security & Production Hardening Gaps:**
   - No authentication, authorization, rate limiting, CORS configuration, `TrustedHostMiddleware`, `ProxyHeadersMiddleware`, request body size limit (`max_body_size=None`), or HTTP security headers (`CSP`, `X-Content-Type-Options`, `X-Frame-Options`, `HSTS`) are configured in FastAPI or `deploy/nginx-data-centre-analyzer.conf`.
   - Swagger/ReDoc/OpenAPI routes remain exposed even when `APP_ENV=production`.
   - `requirements.txt` uses open-ended `>=` constraints without a lockfile while code uses `status.HTTP_422_UNPROCESSABLE_CONTENT` (incompatible with older Starlette versions resolved under `fastapi>=0.115.0`).

Rather than an unnecessary microservices rewrite, the existing **modular layered monolith** should be preserved and hardened incrementally across four prioritized phases.

---

## 2. Project Overview

| Attribute | Verified Repository State |
|---|---|
| **Project Name** | Cloud-Based Data Centre Power Consumption and Efficiency Analyzer |
| **Repository Directory** | `data-centre-efficiency-analyzer` |
| **Git Branch & Commit** | `main` (`1106dd21814a4825ac13460be8ef265b9bcca880`, tracking `origin/main`) |
| **Working Tree State** | `D docs/viva_guide.md` (unstaged deletion), `?? docs/PROJECT_ANALYSIS_REPORT.md` (untracked) |
| **Core Purpose** | Point-in-time data centre electrical efficiency analysis (`PUE`, `DCiE`, `Other Facility Power`), multi-configuration comparison, deterministic recommendations, and optional SQLite history |
| **Supported Power Units** | Instantaneous/average power units `kW`, `MW`, `W` (no time-series energy units `kWh`/`MWh`) |
| **Execution Mode** | Single-process ASGI service (`uvicorn app.main:app`) serving server-rendered HTML + JSON API |
| **Target Deployment** | Local Ubuntu Linux VM or single AWS EC2 Ubuntu instance (`systemd` + optional Nginx) |

### Implementation vs. Documentation Drift Observed

- **`docs/viva_guide.md`:** Referenced in `README.md:90, 244`, but deleted in the working tree (`D docs/viva_guide.md`).
- **`docs/architecture.md`:**
  - Lines `120-137` document an outdated 14-column SQLite schema (`name TEXT NOT NULL`, omitting `it_share_percent`, `cooling_share_percent`, `other_share_percent`, `efficiency_tier`). The actual schema in `app/database/db.py:8-29` defines 18 columns with `configuration_name TEXT NOT NULL`.
  - Directory listing (`docs/architecture.md:18-59`) omits `app/static/js/api.js`, `app/static/js/charts.js`, `app/static/assets/chart.umd.min.js`, and `deploy/`.
- **Health Check Docstring (`app/database/db.py:54`):** States `"Verify the SQLite database is readable and writable."`, whereas the implementation executes only `SELECT 1` (plus `CREATE TABLE IF NOT EXISTS` via `get_connection`).

---

## 3. Backend Technology Stack

All declared and installed versions were verified directly from `requirements.txt`, `.venv/bin/pip list`, `.venv/bin/python --version`, and `app/static/assets/chart.umd.min.js`:

| Layer | Component | Declared (`requirements.txt`) | Installed / Observed (`.venv`) | Role in Backend |
|---|---|---|---|---|
| **Runtime** | Python | `3.10+` (`README.md`) | `3.14.4` | Core interpreter, `decimal`, `sqlite3`, `logging`, `dataclasses` |
| **Web Framework** | FastAPI | `fastapi>=0.115.0` | `0.165.0` | Routing, DI/validation integration, OpenAPI, static/template mounting |
| **ASGI Toolkit** | Starlette | Transitive via FastAPI | `1.10.0` | Routing engine, exception middleware, `BodyLimit`, `StaticFiles`, `Jinja2Templates` |
| **ASGI Server** | Uvicorn (`[standard]`) | `uvicorn[standard]>=0.32.0` | `0.54.0` (`uvloop 0.23.0`, `httptools 0.9.0`, `watchfiles 1.3.0`, `websockets 17.4`) | HTTP/1.1 ASGI server and dev hot-reloader |
| **Validation** | Pydantic v2 | `pydantic>=2.10.0` | `2.14.4` (`pydantic_core 2.50.5`) | Input coercion, cross-field validators, JSON serialization |
| **Templating** | Jinja2 | `jinja2>=3.1.4` | `3.1.6` (`MarkupSafe 3.0.4`) | Renders `app/templates/index.html` (`{{ app_name }}`) |
| **Config Loader** | `python-dotenv` | `python-dotenv>=1.0.1` | `1.2.4` | Loads `.env` at import time in `app/config.py` |
| **Database** | SQLite (`sqlite3`) | Python standard library | Built-in (`sqlite3`) | Optional local file persistence (`data/configurations.db`) |
| **Testing** | `pytest` + `httpx` | `pytest>=8.3.0`, `httpx>=0.27.0` | `pytest 9.2.0`, `httpx 0.28.1` | Unit, schema validation, and `TestClient` API integration tests |
| **Observability (Transitive)** | `opentelemetry-api` | Not declared | `1.45.2` (pulled by FastAPI `0.165.0`) | Used internally by `fastapi.telemetry._asgi` |
| **Frontend Visualization** | Chart.js (UMD) | Vendored asset | `4.4.6` (`app/static/assets/chart.umd.min.js`) | Served statically by FastAPI `/static` mount |

---

## 4. Existing Backend Architecture

### Architectural Pattern Classification

The backend implements a **Modular Layered Monolith** (single deployable Python/FastAPI process organized by technical responsibility into Presentation/API, Domain Logic, Service, and Persistence layers). It is **not** a Clean/Hexagonal Architecture (there are no repository interfaces or dependency-injected abstractions separating `routes.py` from `db_models`) and **not** a microservices architecture.

### Architectural Layers and Interaction Flow

1. **Server & ASGI Entry Layer (`run.py`, `app/main.py`, `app/config.py`):**
   - Loads environment configuration, creates the FastAPI application via `create_app()`, registers `lifespan` startup DB initialization, mounts `/static`, attaches `router`, and registers global exception handlers.
2. **HTTP & Contract Layer (`app/api/routes.py`, `app/schemas.py`):**
   - Defines 1 HTML route (`GET /`), 1 health route (`GET /health`), and 5 JSON REST routes (`/api/calculate`, `/api/compare`, `/api/configurations`, `/api/configurations/{config_id}`).
   - Validates payloads with Pydantic v2 (`app/schemas.py`), maps validated DTOs to domain dataclasses (`_to_calculation_input()`), invokes domain/service/database functions, and serializes Pydantic response schemas.
3. **Core Domain Layer (`app/core/calculations.py`):**
   - Pure, framework-agnostic business math using `decimal.Decimal` and immutable `@dataclass(frozen=True)` structures (`CalculationInput`, `CalculationResult`, `ComparisonResult`, `EfficiencyClassification`). Has zero imports from FastAPI, Pydantic, or `sqlite3`.
4. **Application Service Layer (`app/services/recommendations.py`):**
   - Deterministic, rule-based advisory engine consuming `CalculationResult` and `ComparisonResult` to emit `Recommendation` objects.
5. **Persistence Layer (`app/database/db.py`, `app/database/models.py`):**
   - Raw `sqlite3` DDL, connection context manager, health check, and procedural CRUD functions reading/writing `data/configurations.db` when `ENABLE_HISTORY_DB=true`.

---

## 5. Complete Backend Directory Structure

Transient caches (`.git/`, `.venv/`, `__pycache__/`, `.pytest_cache/`) are excluded below:

```text
data-centre-efficiency-analyzer/
├── .env.example                            # Environment variable template (12 lines; no .env present)
├── .gitignore                              # Ignores .venv, .env, *.db, data/, caches (40 lines)
├── README.md                               # Project documentation & API reference (244 lines)
├── requirements.txt                        # Unpinned (>=) runtime + test dependencies (7 lines)
├── run.py                                  # Uvicorn ASGI launcher reading Settings (21 lines)
├── app/
│   ├── __init__.py                         # Root package docstring (1 line)
│   ├── config.py                           # Env loading (.env), Settings dataclass, get_settings() (63 lines)
│   ├── main.py                             # create_app(), lifespan(), static mount, exception handlers (84 lines)
│   ├── schemas.py                          # Pydantic v2 request/response models & validators (320 lines)
│   ├── api/
│   │   ├── __init__.py                     # API subpackage marker (1 line)
│   │   └── routes.py                       # Jinja2 template setup & 7 HTTP/REST route handlers (289 lines)
│   ├── core/
│   │   ├── __init__.py                     # Core subpackage marker (1 line)
│   │   └── calculations.py                 # Decimal math engine, thresholds, comparisons (333 lines)
│   ├── database/
│   │   ├── __init__.py                     # Database subpackage marker (1 line)
│   │   ├── db.py                           # SQLite DDL, init_db(), get_connection(), check_db_health() (60 lines)
│   │   └── models.py                       # SQLite CRUD functions & row mapper (125 lines)
│   ├── services/
│   │   ├── __init__.py                     # Services subpackage marker (1 line)
│   │   └── recommendations.py              # Single & comparison recommendation generators (244 lines)
│   ├── templates/
│   │   └── index.html                      # Jinja2 single-page dashboard HTML5 shell (499 lines)
│   └── static/
│       ├── assets/chart.umd.min.js         # Vendored Chart.js v4.4.6 UMD bundle (205,889 bytes)
│       ├── css/styles.css                  # Responsive dashboard stylesheet (823 lines)
│       └── js/
│           ├── api.js                      # Fetch API JSON client wrapper (64 lines)
│           ├── app.js                      # UI controller, client validation, DOM rendering (807 lines)
│           └── charts.js                   # Chart.js 4-chart lifecycle manager (214 lines)
├── data/                                   # Gitignored local storage directory
│   └── configurations.db                   # Pre-existing SQLite file (12,288 bytes, 0 rows)
├── deploy/
│   ├── data-centre-analyzer.service        # systemd unit file for EC2 single-worker Uvicorn (18 lines)
│   └── nginx-data-centre-analyzer.conf     # HTTP-only port-80 Nginx reverse proxy template (16 lines)
├── docs/
│   ├── architecture.md                     # Architecture overview (contains schema/file drift; 139 lines)
│   ├── deployment.md                       # AWS EC2 setup, security group, systemd guide (164 lines)
│   └── PROJECT_ANALYSIS_REPORT.md          # Existing untracked workspace analysis report (770 lines)
└── tests/
    ├── __init__.py                         # Test package marker (1 line)
    ├── test_api.py                         # FastAPI TestClient & isolated SQLite integration tests (235 lines)
    ├── test_calculations.py                # Core math, thresholds, comparison, recommendation tests (193 lines)
    └── test_validation.py                  # Pydantic & core invariant rejection tests (180 lines)
```

---

## 6. Module Responsibilities

| Module / File | Key Symbols | Single Responsibility & Coupling |
|---|---|---|
| [`run.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/run.py) | `main()` | Development/CLI entry point. Reads `get_settings()` and calls `uvicorn.run("app.main:app", ...)` with `reload=(settings.app_env == "development")`. |
| [`app/config.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/config.py) | `BASE_DIR`, `_parse_bool()`, `_parse_int()`, `Settings`, `get_settings()` | Calls `load_dotenv(BASE_DIR / ".env", override=False)` at module import; parses env vars dynamically into a frozen `Settings` dataclass on every call. |
| [`app/main.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/main.py) | `STATIC_DIR`, `lifespan()`, `create_app()`, `validation_exception_handler()`, `http_exception_handler()`, `unhandled_exception_handler()`, `app` | Application factory, static files mounting (`/static`), router inclusion, startup SQLite schema creation (`lifespan`), and JSON error envelope normalization. Instantiates module-level `app = create_app()`. |
| [`app/schemas.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/schemas.py) | `PowerUnit`, `_coerce_finite_float()`, `PowerCalculationRequest`, `NamedConfigurationInput`, `CompareConfigurationsRequest`, `PowerCalculationResponse`, `CompareConfigurationsResponse`, `SavedConfigurationItem`, `ConfigurationListResponse`, `DeleteConfigurationResponse`, `HealthResponse` | Defines API data contracts, strict numeric parsing (`BeforeValidator`), cross-field consistency (`model_validator(mode="after")`), and `ConfigDict(extra="forbid")`. |
| [`app/api/routes.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/api/routes.py) | `templates`, `router`, `_to_calculation_input()`, `_to_calculation_response()`, `serve_dashboard()`, `health_check()`, `calculate_efficiency()`, `compare_efficiency()`, `get_configurations()`, `save_configuration()`, `remove_configuration()` | HTTP controller layer mapping FastAPI requests to domain calculations, recommendations, Jinja2 templates, and SQLite CRUD calls. |
| [`app/core/calculations.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/core/calculations.py) | `ALLOWED_POWER_UNITS`, `CalculationInput`, `CalculationResult`, `ComparisonResult`, `EfficiencyClassification`, `_to_decimal()`, `_round_decimal()`, `classify_efficiency()`, `resolve_it_equipment_power()`, `calculate_power_metrics()`, `compare_configurations()` | Pure domain engine computing PUE, DCiE, Other Facility Power, percentage shares, tier classification, narrative explanations, and comparative summaries. |
| [`app/services/recommendations.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/services/recommendations.py) | `Recommendation`, `generate_recommendations()`, `generate_comparison_recommendations()` | Deterministic rule engine deriving advice strictly from calculated results and comparison outcomes. |
| [`app/database/db.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/database/db.py) | `CREATE_CONFIGURATIONS_TABLE_SQL`, `init_db()`, `get_connection()`, `check_db_health()` | SQLite DDL, directory creation, connection context manager, and DB health probe. |
| [`app/database/models.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/database/models.py) | `_row_to_dict()`, `create_configuration()`, `list_configurations()`, `get_configuration_by_id()`, `delete_configuration()` | Parameterized SQLite CRUD helpers returning plain `dict` rows (`get_configuration_by_id` is currently unused by any route). |

---

## 7. Application Lifecycle

### Startup, Request Handling, and Shutdown Behavior

1. **Module Import Phase (`app/main.py:84`, `app/config.py:12`):**
   - Importing `app.main` immediately executes `app/config.py` top-level `load_dotenv(BASE_DIR / ".env", override=False)`.
   - `app/main.py:84` calls `create_app()` at import time:
     - Calls `get_settings()` once to bake `FastAPI(title=settings.app_name, ...)` (OpenAPI title cannot change at runtime after import).
     - Mounts `StaticFiles(directory=str(STATIC_DIR))` at `/static`.
     - Includes `router` from `app/api/routes.py` (which instantiates `Jinja2Templates` at `routes.py:38`).
     - Attaches three exception handlers (`RequestValidationError`, `HTTPException`, `Exception`).
   - **ASGI Middleware Stack (Default FastAPI 0.165.0 / Starlette 1.10.0):** No user middleware is registered (`app.add_middleware` is never called). FastAPI wraps the router in Starlette's `ServerErrorMiddleware`, FastAPI's `TelemetryMiddleware` (`fastapi/telemetry/_asgi.py`), `AppBodyLimitMiddleware` (with `max_body_size=None`, i.e., unlimited), Starlette's `ExceptionMiddleware`, and `AsyncExitStackMiddleware`.
2. **ASGI Startup Lifespan (`app/main.py:21-27`):**
   - Before accepting traffic, `@asynccontextmanager async def lifespan(_: FastAPI)` executes:
     - Re-reads `settings = get_settings()` (allowing test harnesses like `monkeypatch.setenv` to override `ENABLE_HISTORY_DB` and `DATABASE_PATH` before `TestClient(app)` starts).
     - If `settings.enable_history_db` is `True`, invokes `init_db(settings.database_path)`, creating `data/` if absent and executing `CREATE TABLE IF NOT EXISTS configurations (...)`.
   - Note: `lifespan` logs nothing on startup or shutdown and performs no resource cleanup after `yield` (no persistent DB connection pool or background tasks exist).
3. **Uvicorn Configuration:**
   - **Local (`run.py:11-17`):** Reads `HOST` (default `127.0.0.1`), `PORT` (default `8000`), `LOG_LEVEL` (default `info`), and sets `reload=(settings.app_env == "development")`. Note `uvicorn.run("app.main:app", ...)` passes an import string, enabling reloader subprocesses in development.
   - **Production (`deploy/data-centre-analyzer.service:11`):** Executes `.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1`. Notice that `--log-level` is omitted from the systemd `ExecStart` command, so `.env`'s `LOG_LEVEL` variable has no effect under `systemd`.
4. **Configuration Evaluation Overhead:**
   - Because `get_settings()` is **not** cached (deliberately or implicitly, unlike `@lru_cache`), every call to `serve_dashboard()`, `health_check()`, `get_configurations()`, `save_configuration()`, and `remove_configuration()` re-parses environment strings and resolves `Path`. While advantageous for `monkeypatch` isolation in `pytest`, `create_app()` baking `settings.app_name` at import time creates an inconsistent configuration lifecycle.

---

## 8. API Architecture and Endpoint Inventory

### Registered Routes (`app/api/routes.py` & FastAPI Defaults)

All application routes are mounted at root (`/` and `/api/...`) without an API version prefix (e.g., `/api/v1`).

| Method | Path | Handler | Request Input | Response Model & Status | Error Statuses | Auth / Rate Limit |
|---|---|---|---|---|---|---|
| `GET` | `/` | `serve_dashboard` | None (`Request`) | `HTMLResponse` (`200 OK`), excluded from OpenAPI schema (`include_in_schema=False`) | `500` | None |
| `GET` | `/health` | `health_check` | None | `HealthResponse` (`200 OK`, even when `status="degraded"`) | `500` | None |
| `POST` | `/api/calculate` | `calculate_efficiency` | JSON `PowerCalculationRequest` | `PowerCalculationResponse` (`200 OK`) | `422`, `500` | None |
| `POST` | `/api/compare` | `compare_efficiency` | JSON `CompareConfigurationsRequest` | `CompareConfigurationsResponse` (`200 OK`) | `422`, `500` | None |
| `GET` | `/api/configurations` | `get_configurations` | None (no pagination query params) | `ConfigurationListResponse` (`200 OK`) | `500` (uncaught `sqlite3.Error`) | None |
| `POST` | `/api/configurations` | `save_configuration` | JSON `NamedConfigurationInput` | `SavedConfigurationItem` (`201 Created`) | `422`, `503` (DB off), `500` | None |
| `DELETE` | `/api/configurations/{config_id}` | `remove_configuration` | Path `config_id: int` | `DeleteConfigurationResponse` (`200 OK`) | `422` (`<= 0` or non-int), `404`, `503` (DB off), `500` | None |
| `GET` | `/static/{path}` | Starlette `StaticFiles` | Static file path | CSS, JS modules, Chart.js bundle (`200 OK`) | `404` | None |
| `GET` | `/docs`, `/redoc`, `/openapi.json`, `/docs/oauth2-redirect` | FastAPI defaults | None | Swagger UI, ReDoc, OpenAPI 3.1 JSON (`200 OK`) | — | None (always enabled) |

### Complete Request Lifecycle (`POST /api/calculate` Example)

1. Client sends `POST /api/calculate` with `Content-Type: application/json`.
2. FastAPI parses JSON body (`max_body_size=None` -> unbounded payload memory read) and invokes `PowerCalculationRequest` validation (`app/schemas.py`).
3. On validation failure, `RequestValidationError` triggers `validation_exception_handler()` (`app/main.py:47-64`), stripping Pydantic's `"Value error, "` prefix and returning `422` JSON: `{"detail": "<first message>", "errors": [{"field": "...", "message": "..."}]}`.
4. `calculate_efficiency()` (`app/api/routes.py:137-148`) maps `PowerCalculationRequest` to `CalculationInput` via `_to_calculation_input()` (converting/summing in Python `float`), then executes `calculate_power_metrics()` (`app/core/calculations.py:192-286`).
5. Any `ValueError` raised by the core domain engine is caught in `routes.py:143-147` and re-raised as `HTTPException(422, detail=str(exc))`; any unhandled exception (such as `decimal.InvalidOperation`) falls through to `unhandled_exception_handler()` (`app/main.py:73-79`) returning `500`.
6. `_to_calculation_response()` (`app/api/routes.py:65-92`) calls `generate_recommendations(result)`, converts `Recommendation` dataclasses via `asdict()`, constructs `PowerCalculationResponse`, and FastAPI serializes it as JSON (`200 OK`).

### API Governance & Scalability Observations

- **No API Versioning:** Routes use unversioned `/api/...` paths; breaking schema changes cannot coexist with older clients.
- **No Pagination / Filtering / Single-Record Read:** `GET /api/configurations` returns the entire table unconditionally. `db_models.get_configuration_by_id()` exists in `app/database/models.py:108-115` with no corresponding `GET /api/configurations/{config_id}` endpoint.
- **Status Code Constant Compatibility:** `app/main.py:62` and `app/api/routes.py:145, 166, 245, 267` use `status.HTTP_422_UNPROCESSABLE_CONTENT`, which exists in installed Starlette `1.10.0` (where `HTTP_422_UNPROCESSABLE_ENTITY` is deprecated), but is absent in older Starlette versions allowed by `requirements.txt` (`fastapi>=0.115.0`).
- **Response Serialization Consistency:** Error responses return `{"detail": ...}` (or `{"detail": ..., "errors": [...]}` for Pydantic errors, vs `{"detail": ...}` only for domain `ValueError` caught as `HTTPException` in `routes.py`).

---

## 9. Request Validation Architecture

Input validation is implemented across **three distinct layers**, creating defense-in-depth alongside maintenance duplication and behavioral divergence:

| Rule | Frontend (`app/static/js/app.js`) | Schema Layer (`app/schemas.py`) | Domain Core (`app/core/calculations.py`) |
|---|---|---|---|
| **Allowed Power Units** | `<select>` (`kW`, `MW`, `W`) | `Literal["kW", "MW", "W"]` | `ALLOWED_POWER_UNITS = ("kW", "MW", "W")` |
| **Rejection of `NaN`, `Inf`, `bool`, empty** | `Number.isFinite`, `.trim()` | `_coerce_finite_float()` (`isinstance(bool)`, `math.isfinite`, blank string check) | `_to_decimal()` (`isinstance(bool)`, `math.isfinite`) |
| **IT Equipment Power > 0** | `parseFiniteInput` (`> 0` or sum `> 0`) | `PositivePower` / `it_sum > Decimal("0")` | `it_dec <= Decimal("0")` check |
| **Partial IT Breakdown (1–2 fields omitted)** | **Rejected** (`required` + `parseFiniteInput` on all 3) | **Allowed** (`OptionalNonNegativePower`, treats `None`/blank as `0.0`) | **Allowed** (`0.0 if None`) |
| **Direct IT vs Breakdown Sum Match** | Toggle hides unused inputs | `abs(direct_it - it_sum) <= Decimal("0.0001")` | `abs(direct_dec - breakdown_sum) > Decimal("0.0001")` |
| **Cooling Power >= 0** | `parseFiniteInput(..., {allowZero: true})` | `NonNegativePower` (`>= 0`) | `cool_dec < Decimal("0")` |
| **Total Facility Power >= IT + Cooling** | **IEEE-754 `Number` (`total < itPower + cooling`)** | `Decimal` (`total_dec < resolved_it + cooling_dec`) | `Decimal` (`total_dec < it_dec + cool_dec` after premature IT rounding) |
| **Max Power Upper Bound** | None | **None** (`1e308` accepted) | **None** (crashes `_round_decimal` at `>= 1e24`) |
| **Forbid Manual PUE/DCiE Overrides** | Not sent by UI | `ConfigDict(extra="forbid")` | `CalculationInput` has no `pue`/`dcie` fields |
| **Comparison Bounds & Names** | UI auto-suffixes duplicate names; no 20-item UI cap | `min_length=2, max_length=20`; case-insensitive unique names (`casefold()`); single unit | `len >= 2`, single unit, non-empty names (**no duplicate name check**) |

### Structural Validation Flaw: Double `float` <-> `Decimal` Conversion

In `app/schemas.py`, `_coerce_finite_float()` converts incoming JSON values into binary Python `float` (`float(value)`), then `validate_power_consistency()` converts `Decimal(str(float_val))` for exact checking, then `routes.py:_to_calculation_input()` drops back to `float` (and performs `float` addition `(servers or 0.0) + (storage or 0.0) + (networking or 0.0)`), and finally `calculations.py` converts back to `Decimal` via `_to_decimal()` and rounds back to `float` via `_round_decimal()`. Passing `Decimal` directly from Pydantic schemas into `CalculationInput` (or performing all math in `Decimal` until response serialization) would eliminate both redundant validation and float precision loss.

---

## 10. Core Business Logic Analysis

Implemented in [`app/core/calculations.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/core/calculations.py) (333 lines):

### Implemented Algorithms and Data Structures

- **IT Subsystem Aggregation (`resolve_it_equipment_power`, lines 136–189):**
  - If any of `servers_power`, `storage_power`, or `networking_power` is not `None`, missing subsystems default to `0.0` (which causes `PowerCalculationResponse` to emit `0.0` for omitted breakdown fields rather than `None`).
  - Sums subsystems in `Decimal`, enforces `breakdown_sum > 0`, enforces `abs(direct_dec - breakdown_sum) <= Decimal("0.0001")` if `it_equipment_power` is also provided, and **prematurely rounds** all four values to 4 decimal places via `_round_decimal(..., 4)`.
- **Metric Calculation (`calculate_power_metrics`, lines 192–286):**
  - Re-parses rounded IT power (`it_val`), `cooling_power`, and `total_facility_power` into `Decimal`.
  - Computes:
    - `other_dec = total_dec - it_dec - cool_dec`
    - `pue_dec = total_dec / it_dec`
    - `dcie_dec = (it_dec / total_dec) * Decimal("100")`
    - `it_share_dec`, `cool_share_dec`, `other_share_dec` relative to `total_dec`
  - Rounds `pue`, `other_power`, `total_power`, `cool_power`, `it_power` to **4 decimal places** (`ROUND_HALF_UP`), and `dcie`, `it_share_percent`, `cooling_share_percent`, `other_share_percent` to **2 decimal places**.
  - Classifies efficiency via `classify_efficiency(pue)` using the **rounded** `pue` float (`line 245`).
  - Formats narrative strings `pue_explanation` (`{pue:.2f}` and `overhead_per_it = _round_decimal(pue_dec - 1, 2)`) and `dcie_explanation` (`{dcie:.1f}%`).
- **Multi-Configuration Comparison (`compare_configurations`, lines 289–333):**
  - Evaluates each `CalculationInput` via `calculate_power_metrics()`.
  - Selects `best = min(results, key=lambda r: (r.pue, r.total_facility_power))` and `worst = max(results, key=lambda r: (r.pue, r.total_facility_power))`.
  - Computes `pue_spread` (4 decimals) and `dcie_spread` (2 decimals) from rounded results.
  - Checks `equal_it_load = len({r.it_equipment_power for r in results}) == 1` (on rounded `float` IT values) and sets `facility_power_difference = worst.total - best.total` only when equal.

### Edge-Case & Boundary Findings in Core Logic

1. **Premature Rounding of IT Equipment Power (`calculations.py:155, 184-189`):** Verified via isolated script that `it=0.00004 MW` passes `PowerCalculationRequest`, rounds to `0.0`, and fails `calculate_power_metrics()` with `ValueError: IT equipment power must be greater than zero.`; `it=0.00006, cool=0.00002, tot=0.00009 MW` rounds `it` up to `0.0001` and fails with `Total facility power (0.0001 MW) cannot be less than IT equipment power plus cooling power (0.0001 MW).`; and `it=0.00046, tot=0.0008 MW` rounds `it` to `0.0005` yielding `PUE=1.6` instead of `1.7391`.
2. **Unhandled `decimal.InvalidOperation` (`calculations.py:93-97`):** `_round_decimal()` calls `value.quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)`. Under Python's default `Decimal` precision (`prec = 28`), any `Decimal` value with $\ge 25$ integer digits (i.e., $\ge 10^{24}$) exceeds 28 total digits upon `.0001` quantization and raises `decimal.InvalidOperation`, verified to return HTTP `500` for `total_facility_power` of `1e24`, `1e25`, and `1e308`.
3. **Near-Ideal PUE Misclassification (`calculations.py:238, 245`):** `1000.04 / 1000` (`pue_dec = 1.00004`) rounds to `1.0` prior to `classify_efficiency(pue)`, returning `tier="ideal"` (`"Theoretical Ideal"`) despite non-zero cooling (`0.04`). Furthermore, `1004 / 1000` (`pue = 1.004`) classifies as `"Very Efficient"` while `pue_explanation` formats `"A PUE of 1.00 means ... (0.00 kW per kW of IT load...)"` — contradicting the status label.
4. **Independent Percentage Share Rounding Drift (`calculations.py:278-280`):** Verified for `it=1, cooling=1, total=3`: `it_share_percent = 33.33`, `cooling_share_percent = 33.33`, `other_share_percent = 33.33` (sum = `99.99%`).
5. **Tied Comparison Best/Worst Identity (`calculations.py:305-306`):** When all configurations share identical `(pue, total_facility_power)` (e.g., `"Alpha"` and `"Beta"` both `500/200/800`), both `min()` and `max()` select the first element (`"Alpha"`), setting `best_configuration == worst_configuration == "Alpha"`.
6. **Direct-Call Inconsistencies:** `compare_configurations()` does not enforce unique `configuration_name` values when called directly outside Pydantic, and `classify_efficiency()` accepts `bool` check (`isinstance(pue, bool)`) before `math.isfinite(pue)` which would raise `TypeError` rather than `ValueError` on non-numeric strings.

---

## 11. PUE/DCiE Mathematical Verification

### Standard Equations vs. Implementation

1. **Power Usage Effectiveness (PUE):**
   $$\text{PUE} = \frac{\text{Total Facility Power}}{\text{IT Equipment Power}} \quad (\text{Theoretical Ideal} = 1.00)$$
   Implemented in `app/core/calculations.py:231` as `pue_dec = total_dec / it_dec`.
2. **Data Centre Infrastructure Efficiency (DCiE):**
   $$\text{DCiE (\%)} = \left(\frac{\text{IT Equipment Power}}{\text{Total Facility Power}}\right) \times 100 = \frac{100}{\text{PUE}}$$
   Implemented in `app/core/calculations.py:232` as `dcie_dec = (it_dec / total_dec) * Decimal("100")`. Computing DCiE directly from raw `it_dec / total_dec` avoids compounding PUE rounding errors.
3. **Other Facility Power:**
   $$\text{Other Facility Power} = \text{Total Facility Power} - \text{IT Equipment Power} - \text{Cooling Power}$$
   Implemented in `app/core/calculations.py:223` as `other_dec = total_dec - it_dec - cool_dec`.

### Independent Numerical Verification Table

| Scenario | Inputs (`IT / Cool / Total`, Unit) | Exact Mathematical Result | Observed Backend Output | Verdict |
|---|---|---|---|---|
| **Reference Spec Case** | `500 (350+100+50) / 200 / 800 kW` | `Other=100`, `PUE=1.60`, `DCiE=62.5%`, `Moderate` | `other=100.0`, `pue=1.6`, `dcie=62.5`, `tier="moderate"` | **Exact Match** |
| **Theoretical Ideal** | `400 / 0 / 400 kW` | `Other=0`, `PUE=1.00`, `DCiE=100.0%`, `Theoretical Ideal` | `other=0.0`, `pue=1.0`, `dcie=100.0`, `tier="ideal"` | **Exact Match** |
| **IEEE-754 Sum Drift** | `0.1 / 0.2 / 0.3 MW` | `Other=0`, `PUE=3.00`, `DCiE=33.33%`, `Inefficient` | Backend: `other=0.0`, `pue=3.0`, `dcie=33.33` (**UI blocks submission**) | **Backend OK / UI Bug** |
| **Near-Ideal Boundary** | `1000 / 0.04 / 1000.04 kW` | `PUE=1.00004 > 1.00`, `Very Efficient` | `pue=1.0`, `dcie=100.0`, `tier="ideal"`, `status="Theoretical Ideal"` | **Bug Confirmed** |
| **Small MW Load** | `0.00004 / 0.00001 / 0.00008 MW` | `Other=0.00003`, `PUE=2.00`, `DCiE=50.0%`, `Moderate` | Fails with `ValueError: IT equipment power must be greater than zero.` (`422`) | **Bug Confirmed** |
| **Small MW Rounding Inversion** | `0.00006 / 0.00002 / 0.00009 MW` | `Other=0.00001`, `PUE=1.50`, `DCiE=66.67%`, `Efficient` | Fails with `ValueError: Total facility power (0.0001 MW) cannot be less than ...` | **Bug Confirmed** |
| **Extreme Finite Load** | `1 / 0 / 1e24 kW` (or `1e308`) | `PUE=1e24`, `DCiE≈0%`, `Inefficient` | Unhandled `decimal.InvalidOperation` -> **HTTP `500`** | **Bug Confirmed** |
| **Large Float Sum Skew** | `Servers=1e13, Storage=0.0002, Net=0.0002` | `IT=10000000000000.0004` | Schema OK -> `_to_calculation_input` float sum `1e13` -> **HTTP `422` mismatch** | **Bug Confirmed** |

---

## 12. Recommendation Engine Analysis

Implemented in [`app/services/recommendations.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/services/recommendations.py) (244 lines):

- **Separation from Core Engine:** Properly separated into its own service layer (`app/services/`), importing only `CalculationResult` and `ComparisonResult` from `app/core/calculations.py` (`line 5`). `calculations.py` has zero reverse dependency on `recommendations.py`.
- **Single-Configuration Rules (`generate_recommendations`, lines 18–168):**
  1. **Efficiency Tier:** `inefficient` (`critical`), `moderate` (`warning`), `efficient`/`very_efficient`/`ideal` (`success`).
  2. **Cooling Share:** `>= 30.0%` (`warning`), `>= 20.0%` (`info`), or `cooling_power == 0.0` (`info` external-metering reminder). Note: if `0 < cooling_share_percent < 20.0`, no cooling card is emitted.
  3. **Other Facility Overhead:** `>= 15.0%` (`warning`), `>= 10.0%` (`info`).
  4. **IT Subsystem Breakdown:** Triggers when `servers_power`, `storage_power`, and `networking_power` are all non-`None` (`lines 131-153`).
  5. **Comparison Prompt:** Static informational card encouraging multi-scenario comparison (`lines 156-166`).
- **Comparison Rules (`generate_comparison_recommendations`, lines 171–244):**
  - Handles `pue_spread == 0.0` (`Equivalent Efficiency`) vs `pue_spread > 0` (`Most Efficient: ...`, appending power savings only when `equal_it_load` is `True`).
  - Flags highest cooling share (`>= 25.0%`) and highest non-IT other share (`>= 15.0%`).

### Identified Logic & Consistency Issues in Recommendations

1. **Duplicate `best`/`worst` Selection (`recommendations.py:176-177`):** Re-implements `min(comparison.results, key=lambda r: (r.pue, r.total_facility_power))` and `max(...)` instead of reading structured references or extending `ComparisonResult`, creating potential divergence if tie-breaking rules change.
2. **Partial IT Breakdown Distortion (`recommendations.py:131-153`):** When a user submits only `servers_power=350` (omitting `storage_power` and `networking_power`), `resolve_it_equipment_power()` coerces omitted subsystems to `0.0`, causing `generate_recommendations()` to emit `"Servers represent the largest share of IT equipment power at 350 kW (100.0%)"` even though storage/networking were simply omitted rather than measured as zero.
3. **Float Division & Tie Arbitrariness (`recommendations.py:141-142`):** Computes `dominant_pct = (dominant_val / result.it_equipment_power) * 100.0` using raw float arithmetic rather than `Decimal`, and breaks ties (`servers == storage`) arbitrarily by list order (`Servers` always wins).
4. **Equal-PUE Different-Load Edge Case (`recommendations.py:179`):** If two configurations have identical PUE (`pue_spread == 0.0`) but different total facility power (`500/750` vs `1000/1500`), it omits any distinction despite `ComparisonResult.best_configuration` and `worst_configuration` differing by `total_facility_power`.

---

## 13. Database Architecture

Implemented in [`app/database/db.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/database/db.py) (60 lines) and [`app/database/models.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/database/models.py) (125 lines):

### Connection Management & Lifecycle

- **Driver:** Python standard-library `sqlite3` (no SQLAlchemy, no connection pool, no async driver).
- **Repeated Database Initialization (`db.py:43`):**
  - `init_db(db_path)` is executed at application startup inside `lifespan()` (`app/main.py:26`).
  - However, `get_connection(db_path)` (`db.py:41-50`) calls `init_db(db_path)` **again on every single database call** (`check_db_health`, `list_configurations`, `create_configuration`, `get_configuration_by_id`, `delete_configuration`).
  - Consequently, every single `/health` probe and `/api/configurations*` request executes `db_path.parent.mkdir(parents=True, exist_ok=True)`, opens a temporary connection `#1` to run `CREATE TABLE IF NOT EXISTS`, commits, leaves connection `#1` to close via garbage collection rather than an explicit `conn.close()` (`with sqlite3.connect(...) as conn:` in Python `sqlite3` only manages transactions, not connection closure), and then opens connection `#2` to perform the actual query.
- **Async/Sync Execution Mismatch (`app/api/routes.py`):**
  - `health_check`, `get_configurations`, `save_configuration`, and `remove_configuration` are declared `async def`, yet synchronously call `sqlite3` inside the asyncio event loop thread. Under concurrent traffic or SQLite write lock contention (up to Python's default 5-second `busy_timeout`), the entire server stalls—including non-DB endpoints like `/api/calculate` and `/static/*`.
- **SQL Query Safety:** All CRUD queries in `models.py` use parameterized `?` placeholders (`INSERT INTO ... VALUES (?, ...)`, `WHERE id = ?`, `DELETE FROM ... WHERE id = ?`). **Zero SQL injection vulnerabilities exist.**
- **Transaction & Error Handling:**
  - `get_connection()` commits on context exit and closes in `finally`, but lacks an explicit `except:` `conn.rollback()` before closing.
  - `check_db_health()` catches `sqlite3.Error`, whereas `models.py` and `routes.py` CRUD functions perform zero `sqlite3.Error` / `OSError` handling (`sqlite3.OperationalError` becomes HTTP `500`).
- **Concurrency & SQLite PRAGMAs (Verified on `data/configurations.db` and fresh DB):**
  - `journal_mode = delete` (not `WAL`; readers and writers block each other).
  - `synchronous = 2` (`FULL`).
  - `busy_timeout = 5000` (5 seconds default from `sqlite3.connect`).
  - `foreign_keys = 0` (`OFF`).
- **Backup, Recovery & Migrations:** Zero migration framework (no Alembic, no `PRAGMA user_version`), and zero automated backup/export scripts. `data/configurations.db` currently exists on disk (`12,288` bytes, `0` rows).

---

## 14. Database Schema Analysis

Verified directly against `data/configurations.db` (`sqlite_master`) and `app/database/db.py:8-29`:

```sql
CREATE TABLE IF NOT EXISTS configurations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    configuration_name TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'kW',
    servers_power REAL,
    storage_power REAL,
    networking_power REAL,
    it_equipment_power REAL NOT NULL,
    cooling_power REAL NOT NULL,
    total_facility_power REAL NOT NULL,
    other_facility_power REAL NOT NULL,
    pue REAL NOT NULL,
    dcie REAL NOT NULL,
    it_share_percent REAL NOT NULL,
    cooling_share_percent REAL NOT NULL,
    other_share_percent REAL NOT NULL,
    efficiency_tier TEXT NOT NULL,
    efficiency_status TEXT NOT NULL,
    created_at TEXT NOT NULL
);
```

### Schema Design Critique

| Aspect | Current State | Assessment & Gap |
|---|---|---|
| **Primary Key** | `id INTEGER PRIMARY KEY AUTOINCREMENT` | `AUTOINCREMENT` creates `sqlite_sequence` overhead; standard `INTEGER PRIMARY KEY` suffices unless monotonic non-reuse is strictly required. |
| **Data Types for Power/Metrics** | `REAL` (64-bit IEEE-754 float) | Risks subtle representation variance compared to exact `Decimal` inputs (though acceptable for 4-decimal display). |
| **Database-Level Integrity Constraints** | Only `NOT NULL` | Missing `CHECK (unit IN ('kW', 'MW', 'W'))`, `CHECK (it_equipment_power > 0)`, `CHECK (cooling_power >= 0)`, `CHECK (total_facility_power >= it_equipment_power + cooling_power)`, `CHECK (pue >= 1.0)`. |
| **Indexes** | None beyond implicit `rowid` primary key (`Indexes: []`) | `ORDER BY id DESC` uses primary B-tree cleanly, but filtering or sorting by `created_at`, `configuration_name`, or `efficiency_tier` in future features would trigger full table scans. |
| **Timestamps** | `created_at TEXT NOT NULL` (UTC ISO-8601 `timespec="seconds"`, e.g. `2026-11-24T...Z`/`+00:00`) | Good ISO-8601 UTC format; lacks `updated_at` and owner/tenant metadata (`owner_id`). |
| **Schema Documentation Drift** | `docs/architecture.md:120-137` | Outdated 14-column DDL (`name` instead of `configuration_name`, missing 4 columns). |

---

## 15. Error Handling and Logging

### Error Handling (`app/main.py:47-80` & `app/api/routes.py`)

- **Pydantic Validation (`422`):** `validation_exception_handler()` catches `RequestValidationError`, removes `"body"` from location tuples, strips `"Value error, "` prefixes, and returns `{"detail": <summary>, "errors": [{"field": ..., "message": ...}]}`.
- **Explicit HTTP Errors:** `http_exception_handler()` returns `{"detail": exc.detail}` with `exc.status_code` (`404`, `422`, `503`). Note that domain `ValueError` caught in `routes.py` raises `HTTPException(422)`, which omits the `"errors": [...]` list present on schema `422` responses—an inconsistent `422` shape.
- **Unhandled Exceptions (`500`):** `unhandled_exception_handler()` logs `logger.exception("Unhandled server error: %s", exc)` and returns a safe generic message (`{"detail": "An unexpected internal server error occurred."}`) without leaking tracebacks to clients.
- **Database Errors:** Missing `sqlite3.Error` catches in CRUD routes cause database lock/permission/IO errors to hit the `500` handler instead of `503 Service Unavailable`.

### Logging Architecture (`app/config.py`, `app/main.py`, `run.py`, `deploy/data-centre-analyzer.service`)

- **No Application Logging Setup:** `logging.basicConfig()` or structured JSON formatters are never configured in `app/`. Only `app/main.py:17` instantiates `logger = logging.getLogger(__name__)`, and **zero other backend modules log anything** (`routes.py`, `calculations.py`, `recommendations.py`, `db.py`, `models.py` contain zero `logger` calls).
- **Silent `INFO`/`DEBUG` App Logs:** Because `app.main` relies on Python's default root logger (`lastResort` at `WARNING+`), `LOG_LEVEL=debug` or `LOG_LEVEL=info` only controls Uvicorn's own loggers in `run.py` and is ignored altogether in `deploy/data-centre-analyzer.service`.
- **No Request Correlation / Audit Logging:** There are no request IDs, user action audit trails (who deleted a configuration), or latency metrics.

---

## 16. Security Architecture Assessment

Every security control below was verified directly against `app/main.py`, `app/api/routes.py`, `app/schemas.py`, `app/database/`, `app/templates/index.html`, `app/static/js/app.js`, and `deploy/`:

| Security Domain | Finding & Observed Evidence | Severity | Real Security Impact | Recommended Mitigation |
|---|---|---|---|---|
| **Authentication & Authorization** | Zero auth checks across all 7 endpoints (`routes.py`); no ownership column in SQLite (`db.py`). | **High** | Any network client on exposed EC2 port `8000`/`80` can view, insert, and permanently delete all saved configurations (`GET/POST/DELETE /api/configurations`). | Add API key / Bearer token or session authentication before internet exposure; restrict destructive endpoints (`POST`/`DELETE`) and enforce ownership checks. |
| **Numeric Bounds / DoS (`InvalidOperation`)** | `schemas.py` enforces `math.isfinite` without upper limits; `calculations.py:96` crashes with unhandled `decimal.InvalidOperation` for inputs `>= 1e24`. | **High** | Unauthenticated single `POST /api/calculate` or `/api/compare` with `total_facility_power: 1e308` induces deterministic HTTP `500` exceptions and error-log flooding. | Enforce realistic physical bounds in `schemas.py` (`le=1e12` or unit-scaled max) and catch `InvalidOperation` / use bounded Decimal context in `calculations.py`. |
| **Rate Limiting & Resource Abuse** | No rate limiting in FastAPI (`main.py`) or Nginx (`deploy/nginx-data-centre-analyzer.conf`). `max_body_size=None` in FastAPI. | **High** | Attackers can flood `POST /api/configurations` to exhaust disk space (`data/configurations.db`), send multi-MB JSON payloads to exhaust RAM, or saturate the event loop with repeated DB writes. | Configure `FastAPI(..., max_body_size=65536)` (or Nginx `client_max_body_size 64k`), add `limit_req_zone` in Nginx and/or `slowapi` per-IP limits in FastAPI. |
| **Event-Loop Blocking DoS** | `async def` routes call blocking synchronous `sqlite3` (`routes.py:112, 208, 230, 263`). | **Medium** | Concurrent SQLite lock waits (`busy_timeout=5000ms`) or slow EBS disk I/O freeze the entire single-worker ASGI process across all routes. | Convert DB routes to sync `def` (FastAPI threadpool) or adopt `aiosqlite` with non-blocking execution and WAL mode. |
| **HTTP Security Headers & CSP** | Neither FastAPI nor `deploy/nginx-data-centre-analyzer.conf` sets `X-Content-Type-Options`, `X-Frame-Options`, `CSP`, `Referrer-Policy`, `Permissions-Policy`, or `HSTS`. `index.html` uses 7 inline `style` attributes. | **Medium** | Leaves users exposed to clickjacking, MIME-sniffing, and plain-HTTP downgrade/MITM when deployed without TLS. | Add security headers middleware (or Nginx `add_header`), move inline styles to `styles.css` to support strict `CSP` (`default-src 'self'`), and enable HTTPS/TLS (`443`) + HSTS. |
| **Production API Docs Exposure** | `docs_url="/docs"`, `redoc_url="/redoc"`, `openapi_url="/openapi.json"` remain active regardless of `APP_ENV=production` (`main.py:34-42`). | **Medium** | Exposes complete interactive API surface and schemas to automated scanners in production environments. | Disable `docs_url`, `redoc_url`, and `openapi_url` (`None`) when `settings.app_env == "production"`, or protect behind admin auth/IP restriction. |
| **Trusted Host & Proxy Headers** | `TrustedHostMiddleware` and Uvicorn/Starlette `ProxyHeadersMiddleware` are absent even though Nginx forwards `X-Forwarded-For` / `X-Forwarded-Proto`. | **Medium** | Host-header poisoning risk and inaccurate client IP/scheme awareness behind Nginx. | Add `TrustedHostMiddleware(allowed_hosts=...)` configured via env vars and `--proxy-headers` / `ProxyHeadersMiddleware` scoped to `127.0.0.1`. |
| **CORS Policy** | `CORSMiddleware` is omitted. | **Low / Info** | Safe default for same-origin UI (browsers block cross-origin reads); however, non-browser `curl`/scripts bypass CORS, and future separate frontends require explicit `allow_origins`. | Keep disabled if strictly same-origin, or explicitly configure `CORSMiddleware` with strict `allow_origins` allowlist (never `*` with credentials). |
| **Unbounded History Retrieval** | `GET /api/configurations` returns all DB rows (`SELECT *`) with no `LIMIT`. | **Low** | Large accumulated DB tables degrade response latency and increase memory usage per request. | Enforce `limit` (default e.g. `50`, max `200`) and `offset` pagination. |
| **SQL Injection** | Parameterized `?` placeholders used exclusively across `app/database/models.py`. | **Informational (Pass)** | No SQL injection vector observed. | Maintain strict parameterized queries in all future filters/sorts. |
| **Cross-Site Scripting (XSS)** | Jinja2 autoescapes `{{ app_name }}` (`index.html:6, 15`); `app.js` uses `textContent`, `createTextNode`, `createElement` (never `innerHTML`). | **Informational (Pass)** | Stored `configuration_name` payloads cannot execute scripts in the current dashboard DOM. | Maintain `textContent` discipline; add `CSP` as defense-in-depth. |
| **Secret Management & Error Disclosure** | `.env` is excluded in `.gitignore`; `unhandled_exception_handler` masks tracebacks in HTTP `500`. | **Informational (Pass)** | No secrets in repo; no stack traces returned to HTTP clients. | Ensure future secrets (`SECRET_KEY`, API keys) use AWS Secrets Manager / env injection rather than committed files. |

---

## 17. Performance and Scalability Analysis

### Execution & Throughput Assessment

- **Compute Routes (`POST /api/calculate`, `POST /api/compare`):** Pure in-memory `Decimal` arithmetic (`2–20` items max in `/api/compare`) executes in sub-millisecond time. `async def` is appropriate here because no blocking I/O occurs.
- **Database Routes (`GET /health`, `GET/POST/DELETE /api/configurations`):**
  - **Double Connection + Repeated DDL:** Every DB request opens 2 SQLite connections (`init_db` + operational query), runs `mkdir` and `CREATE TABLE IF NOT EXISTS`, and blocks the asyncio event loop.
  - **Unbounded History Transfer:** `GET /api/configurations` loads all rows into Python dicts, validates every item through Pydantic `SavedConfigurationItem`, and serializes the entire array.
  - **SQLite Locking (`DELETE` journal mode):** Without `WAL` (`PRAGMA journal_mode=WAL`), writers acquire exclusive locks that block concurrent readers.
- **Single-Worker Limitation & Horizontal Scaling Readiness:**
  - `deploy/data-centre-analyzer.service:11` pins `--workers 1` explicitly to avoid SQLite multi-process write contention.
  - Because state (`data/configurations.db`) lives on local instance EBS storage and `--workers` is `1`, the architecture **cannot scale horizontally** behind an AWS Load Balancer without migrating persistence to a shared client-server database (e.g., PostgreSQL / Amazon RDS).
  - **Workload Suitability Verdict:** Adequate for its intended low-concurrency academic demonstration or single-team internal tool (`< ~20` req/s), **not** suitable for multi-user concurrent production traffic without fixing async/sync blocking, repeated `init_db`, pagination, and WAL/PostgreSQL storage.

---

## 18. Testing and QA Assessment

### Existing Test Suite Coverage

Inspected `tests/test_calculations.py` (193 lines), `tests/test_validation.py` (180 lines), and `tests/test_api.py` (235 lines):

- **Unit & Mathematical Tests (`tests/test_calculations.py`, 8 tests):** Covers reference example (`500/200/800`), IT breakdown summation, ideal `1.00`, `0.1 + 0.2 = 0.3` IEEE-754 avoidance, PUE tier boundaries (`1.0`, `1.002`, `1.20`, `1.2001`, `1.50`, `1.5001`, `2.00`, `2.0001`), equal/unequal IT comparisons, and recommendation generation.
- **Validation Tests (`tests/test_validation.py`, 16 test cases across 8 functions):** Covers zero/negative IT/cooling/total inputs, `Total < IT + Cooling`, IT mismatch, parametrized `nan`/`inf`/`-inf`/booleans/empty/whitespace/non-numeric/`None`, forbidden `pue`/`dcie` extra fields, and invalid comparison counts/mixed units/duplicate names.
- **API & SQLite Integration Tests (`tests/test_api.py`, 7 tests):** Uses `tmp_path` + `monkeypatch.setenv` to isolate SQLite DBs cleanly; covers `/`, `/docs`, `/openapi.json`, all 5 `/static/*` files, `/health`, `/api/calculate`, `/api/compare`, SQLite CRUD (`GET/POST/DELETE`, `404`, `422`), and `ENABLE_HISTORY_DB=false` (`503` on writes, `200` on `/api/calculate`).

### Executed Test Results (Observed)

Command executed with isolated temporary SQLite databases (`tmp_path`):

```bash
.venv/bin/pytest -v
```

- **Result:** **`31 passed, 1 warning in 0.49s`** (exit code `0`).
- **Warning Observed:** `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.` (from `fastapi/testclient.py:1` with `starlette==1.10.0` and `httpx==0.28.1`).
- **Post-Test DB Verification:** `data/configurations.db` remained untouched at `0` rows (`12,288` bytes).

### Identified Testing Gaps (Missing Regression Coverage)

1. **No extreme value tests:** No tests for `>= 1e24` or `1e308` (`decimal.InvalidOperation` 500 crash).
2. **No small MW precision tests:** No tests for `< 0.0001 MW` (`0.00004`, `0.00006`, `0.00046`).
3. **No near-ideal boundary tests:** `test_efficiency_thresholds_boundaries` jumps from `1.0` directly to `1.002`, missing `1.00004` (`PUE` rounding to `1.0` -> false `"ideal"`).
4. **No SQLite failure/concurrency/readonly tests:** No tests simulating `sqlite3.OperationalError` (`database is locked`, read-only file, corrupted DB) or concurrent async requests.
5. **No partial IT breakdown tests:** No tests verifying behavior when only 1 or 2 of `servers`/`storage`/`networking` are provided.
6. **No tied comparison or large-history pagination tests.**
7. **No JavaScript/UI automated tests:** `app.js` validation (`0.1 + 0.2 = 0.3` client rejection) is untested.

---

## 19. Deployment and AWS Readiness

### Implemented Deployment Artifacts

- **Systemd Unit ([`deploy/data-centre-analyzer.service`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/deploy/data-centre-analyzer.service)):** Configures `Type=simple`, `User=ubuntu`, `WorkingDirectory=/home/ubuntu/data-centre-efficiency-analyzer`, `EnvironmentFile=.../.env`, single-worker Uvicorn on `0.0.0.0:8000`, `Restart=always`, `RestartSec=5`, `journald` logging.
- **Nginx Reverse Proxy ([`deploy/nginx-data-centre-analyzer.conf`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/deploy/nginx-data-centre-analyzer.conf)):** Listens on HTTP port `80` (`server_name _;`), proxies `/` to `http://127.0.0.1:8000` with `Host`, `X-Real-IP`, `X-Forwarded-For`, and `X-Forwarded-Proto`.
- **EC2 Guide ([`docs/deployment.md`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/docs/deployment.md)):** Documents `t3.micro`/`t2.micro` Ubuntu LTS setup, least-privilege SSH (`22` restricted to My IP), port `8000` or `80` ingress, and shutdown/cost guidance.

### Implemented vs. Missing Infrastructure Matrix

| Infrastructure Capability | Status | Details & Gaps |
|---|---|---|
| `systemd` Supervision | **Implemented** | Hardcodes `/home/ubuntu/...` paths and `--workers 1`; ignores `LOG_LEVEL` from `.env`. |
| Nginx Port-80 Proxy | **Implemented (Basic)** | HTTP-only (no TLS/443, no `client_max_body_size`, no rate limiting, no security headers, no static file offloading). |
| HTTPS / TLS Termination | **Missing** | Plaintext HTTP only; credentials or saved configuration data travel unencrypted. |
| Docker / Containerization | **Missing** | No `Dockerfile`, `docker-compose.yml`, or `.dockerignore`. |
| CI/CD Pipeline | **Missing** | No `.github/workflows/` for automated `pytest`, linting (`ruff`), type checking (`mypy`), or security scanning (`pip-audit`/`bandit`). |
| Health Check Readiness | **Inadequate** | `GET /health` always returns `200` even when DB is degraded (`database_ok: false`) and does not test DB writability. |
| Persistent Storage & Backups | **Local EBS Only** | Relies on single-instance EBS `data/configurations.db` without automated backups or S3 snapshots. |
| Monitoring & Alerting | **Missing** | Relies solely on `journalctl` stdout/stderr; no Prometheus metrics, structured logs, or CloudWatch alarms. |

---

## 20. Identified Bugs and Technical Debt

### Phase 3 Hypothesis Verification Matrix

| # | Audit Hypothesis | Verification Verdict | Exact Code Evidence & Observed Reproduction |
|---|---|---|---|
| **1** | `Decimal InvalidOperation` on extreme finite values | **CONFIRMED** | `app/schemas.py:27` allows any finite float; `app/core/calculations.py:96` (`_round_decimal`) crashes when digits exceed 28 (`>= 1e24`). `POST /api/calculate` with `total_facility_power=1e24`, `1e25`, or `1e308` returns **HTTP `500`**. |
| **2** | Premature rounding of IT equipment power | **CONFIRMED** | `app/core/calculations.py:155, 184-189` rounds IT power to 4 decimals before `calculate_power_metrics()`. `0.00004 MW` fails (`422`); `0.00006 MW` (`tot=0.00009`) rounds to `0.0001` and fails `Total >= IT + Cooling`; `0.00046 MW` (`tot=0.0008`) produces `PUE 1.6` instead of `1.7391`. |
| **3** | Incorrect near-ideal PUE classification | **CONFIRMED** | `app/core/calculations.py:238, 245` rounds `pue_dec` before `classify_efficiency(pue)`. `1000.04 / 1000` (`1.00004`) rounds to `1.0` and classifies as `"Theoretical Ideal"`. `1004 / 1000` classifies `"Very Efficient"` while `pue_explanation` prints `"A PUE of 1.00 ... (0.00 kW ...)"`. |
| **4** | JavaScript/backend numerical validation inconsistency | **CONFIRMED** | `app/static/js/app.js:199, 767` uses IEEE-754 `Number` addition (`0.1 + 0.2 === 0.30000000000000004 > 0.3`), rejecting valid `0.1/0.2/0.3` inputs accepted by backend `Decimal`. Also requires all 3 IT breakdown inputs (`app.js:185-187`) unlike `schemas.py:86-97`. |
| **5** | Blocking SQLite operations inside `async def` routes | **CONFIRMED** | `app/api/routes.py:112, 208, 230, 263` declare `async def` handlers that synchronously invoke `sqlite3` (`db.py`, `models.py`) directly on the asyncio event loop thread. |
| **6** | Repeated database initialization | **CONFIRMED** | `app/main.py:26` runs `init_db()` at startup AND `app/database/db.py:43` (`get_connection`) calls `init_db()` on every query, opening two connections per DB request (and `init_db` omits explicit `conn.close()`). |
| **7** | Missing SQLite error handling | **CONFIRMED** | `check_db_health()` (`db.py:59`) catches `sqlite3.Error`, but `models.py` CRUD functions and `routes.py` endpoints (`214, 249, 278`) have zero `sqlite3.Error`/`OSError` handlers, exposing DB lock/IO failures as HTTP `500`. `get_connection()` also lacks `conn.rollback()` on exception. |
| **8** | Unbounded configuration-history retrieval | **CONFIRMED** | `app/database/models.py:103` runs `SELECT * FROM configurations ORDER BY id DESC` with no `LIMIT`/`OFFSET`; `GET /api/configurations` (`routes.py:208`) exposes no pagination params. |
| **9** | Missing authentication and authorization | **CONFIRMED** | Zero auth dependencies or middleware exist in `app/main.py` or `app/api/routes.py`; all CRUD and compute endpoints are publicly writable/deletable. |
| **10** | Missing rate limiting and security headers | **CONFIRMED** | Zero rate limiting or security headers exist in `app/main.py` or `deploy/nginx-data-centre-analyzer.conf`; `index.html` contains 7 inline `style="..."` attributes complicating strict CSP. |
| **11** | Inadequate production health-check behavior | **CONFIRMED** | `GET /health` (`routes.py:112-128`) always returns HTTP `200` even when `db_ok=False` (`status="degraded"`). `check_db_health()` (`db.py:53-60`) only runs `SELECT 1` and returns `True` on a `0o444` read-only DB file despite its `"readable and writable"` docstring. |
| **12** | Dependency version compatibility | **CONFIRMED** | `requirements.txt` uses unbounded `>=` constraints (`fastapi>=0.115.0`) while `main.py` & `routes.py` use `status.HTTP_422_UNPROCESSABLE_CONTENT` (unavailable on older Starlette versions compatible with `fastapi>=0.115.0`). Test suite emits `StarletteDeprecationWarning` (`httpx` vs `httpx2` in `starlette==1.10.0`). |
| **13** | Database migration and backup limitations | **CONFIRMED** | Uses static `CREATE TABLE IF NOT EXISTS` (`db.py:8-29`) without `PRAGMA user_version` or Alembic, runs in `delete` journal mode without `CHECK` constraints or secondary indexes, lacks backups, and has outdated DDL in `docs/architecture.md:120-137`. |

### Additional Verified Technical Debt & Bugs Discovered

- **`_to_calculation_input()` Float Pre-Summation Mismatch (`app/api/routes.py:45-51`):** Summing `servers_power + storage_power + networking_power` in binary `float` before `resolve_it_equipment_power()` causes `servers=1e13, storage=0.0002, networking=0.0002` to fail `resolve_it_equipment_power()` (`422`) after passing `PowerCalculationRequest`.
- **Duplicate `best`/`worst` & Tied Comparison Edge Case (`app/core/calculations.py:305-306`, `app/services/recommendations.py:176-177`):** When two configurations have identical `(pue, total_facility_power)`, `best_configuration == worst_configuration`, and `recommendations.py` duplicates the `min`/`max` logic.
- **Unmapped `get_configuration_by_id()` Dead Code (`app/database/models.py:108-115`):** Implemented without an API endpoint or test coverage.
- **Inconsistent `422` Error Schema (`app/main.py:61-64` vs `app/api/routes.py:144-147`):** Schema errors return `{"detail": ..., "errors": [...]}`; domain `ValueError` handlers return only `{"detail": ...}`.
- **Partial Breakdown Zero Coercion (`app/core/calculations.py:157-161`):** Coerces omitted `None` subsystems to `0.0`, misleading `recommendations.py:131-153` into reporting unmeasured subsystems as `0` with `100.0%` dominance.

---

## 21. Architecture Risk Assessment

| Risk Area | Likelihood | Impact | Overall Risk | Primary Driver |
|---|---|---|---|---|
| **Unhandled `500` via Extreme Inputs (`InvalidOperation`)** | Medium (public input) | High | **High** | No numeric upper bound in `schemas.py`; `quantize()` overflow at `>= 1e24`. |
| **Unauthenticated Data Tampering / Deletion** | High (if internet-exposed) | High | **High** | Unauthenticated `POST`/`DELETE /api/configurations` on public EC2 port `8000`/`80`. |
| **Event-Loop Blocking & DB Contention Under Load** | Medium | High | **High** | Sync `sqlite3` in `async def` routes + double connections + `DELETE` journal mode. |
| **Precision Distortion on Small MW & Near-Ideal Facilities** | Medium | Medium | **Medium** | Premature 4-decimal IT rounding + post-rounding PUE classification + JS float validation. |
| **Silent Read-Only / Lock DB Failures** | Medium | Medium | **Medium** | `check_db_health()` reports healthy on read-only DB; `/health` returns `200`; CRUD routes raise `500`. |
| **Dependency Drift Across Clean Installs** | Medium | Medium | **Medium** | Unbounded `>=` in `requirements.txt` vs `HTTP_422_UNPROCESSABLE_CONTENT`. |
| **Single-Node Storage Loss / No Horizontal Scaling** | Low (academic) / High (prod) | High | **Medium** | Ephemeral single-instance SQLite without backups, migrations, or RDS option. |

---

## 22. Prioritized Improvement Roadmap

### Priority 1 — Critical (Mathematical Correctness, Numerical Stability, Input Boundaries & Production Security)

#### P1.1: Eliminate `decimal.InvalidOperation` and Enforce Physical Upper Bounds
- **Problem:** Finite inputs `>= 1e24` (up to `1e308`) pass validation and crash `_round_decimal()` with unhandled `decimal.InvalidOperation` (HTTP `500`).
- **Evidence:** `app/schemas.py:27`, `app/core/calculations.py:93-97`, reproduced on `POST /api/calculate` (`1e24`, `1e25`, `1e308`).
- **Technical Impact:** Deterministic `500` server errors and unparseable/artifact-laden explanation text (`99999999999999991611392.00`).
- **Proposed Solution:** Enforce sensible numeric upper bounds in `schemas.py` (e.g., `MAX_POWER_VALUE = 1e12` in `Field(le=...)` or `_coerce_finite_float`), format large PUE safely, and guard `quantize()` in `_round_decimal()` with explicit context precision / `InvalidOperation` handling.
- **Expected Benefit:** Zero `InvalidOperation` crashes; predictable `422` rejections for unphysical values.
- **Implementation Priority:** Priority 1 — Critical.
- **Acceptance Criteria:** `POST /api/calculate` and `POST /api/compare` with `1e24`, `1e25`, `1e308` return HTTP `422` with clear validation detail; unit & API regression tests pass.

#### P1.2: Remove Premature IT Power Rounding and `float` Pre-Summation
- **Problem:** `resolve_it_equipment_power()` prematurely rounds IT values to 4 decimals (`0.0001`), and `_to_calculation_input()` sums subsystem powers in `float` prior to `Decimal` verification.
- **Evidence:** `app/core/calculations.py:155, 184-189`, `app/api/routes.py:45-51`; verified failures on `0.00004 MW`, `0.00006 MW`, `0.00046 MW`, and `1e13 + 0.0002 + 0.0002`.
- **Technical Impact:** False `422` errors on valid MW readings, ~8% PUE inaccuracies around `0.00046 MW`, and float mismatch errors on large loads.
- **Proposed Solution:** Keep `CalculationInput` fields and internal calculations in exact `Decimal` (converting from validated strings/numbers once in `schemas.py`), return unrounded `Decimal` values from `resolve_it_equipment_power()`, remove float summation from `_to_calculation_input()`, and round only serialized output fields (using adaptive precision or >= 6 decimals for small MW values).
- **Expected Benefit:** Exact precision across `W`, `kW`, and `MW` scales from micro-loads to gigawatt campuses.
- **Implementation Priority:** Priority 1 — Critical.
- **Acceptance Criteria:** `0.00004 MW` / `0.00001 MW` / `0.00008 MW` returns `PUE=2.00`, `0.00006/0.00002/0.00009` returns `PUE=1.50`, and `1e13 + 0.0002 + 0.0002` succeeds without mismatch.

#### P1.3: Fix Near-Ideal PUE Classification & Explanation Consistency
- **Problem:** `calculate_power_metrics()` classifies efficiency using 4-decimal rounded `pue` instead of exact `pue_dec` / `total_dec == it_dec`, and `pue_explanation` rounds `pue` to 2 decimals.
- **Evidence:** `app/core/calculations.py:105, 238, 245-253`; verified `1000.04 / 1000` returns `"Theoretical Ideal"` and `1004 / 1000` prints `"A PUE of 1.00 ... Status: Very Efficient"`.
- **Technical Impact:** Misleads operators into believing non-ideal facilities have zero overhead.
- **Proposed Solution:** Pass unrounded `pue_dec` (or check `total_dec == it_dec` explicitly) into `classify_efficiency()`, and display 3–4 decimal places in `pue_explanation` when `1.00 < pue_dec < 1.005` (or `pue` differs from `round(pue, 2)`).
- **Expected Benefit:** Strict mathematical truthfulness for `"Theoretical Ideal"` vs `"Very Efficient"`.
- **Implementation Priority:** Priority 1 — Critical.
- **Acceptance Criteria:** `1000.04 / 1000` classifies as `"Very Efficient"` (`very_efficient`); only exact `total == it` (`cooling=0, other=0`) classifies as `"Theoretical Ideal"`.

#### P1.4: Align Frontend JS Validation with Backend `Decimal` Rules
- **Problem:** `app.js` checks `total < itPower + cooling` in IEEE-754 float64 and rejects partial IT breakdown fields.
- **Evidence:** `app/static/js/app.js:185-187, 199, 767`; `0.1 + 0.2 = 0.30000000000000004 > 0.3` fails in UI despite backend passing `test_decimal_precision_avoids_negative_other_power`.
- **Technical Impact:** Users entering MW values like `0.1 + 0.2 = 0.3` are blocked from submitting valid calculations via the web UI.
- **Proposed Solution:** Perform scaled-integer or fixed-decimal string comparison (or tolerance-free decimal parser helper) in `app.js`, or let the backend serve as authoritative validator for borderline equality while keeping simple non-negative checks client-side. Align partial IT breakdown support.
- **Expected Benefit:** Consistent validation UX between browser and REST API.
- **Implementation Priority:** Priority 1 — Critical.
- **Acceptance Criteria:** Submitting `0.1 MW` IT + `0.2 MW` Cooling + `0.3 MW` Total in browser calculator and comparison form succeeds with `200 OK`.

#### P1.5: Implement Authentication, Rate Limiting, Security Headers & Body Size Caps
- **Problem:** All API endpoints lack authentication, rate limiting, security headers, CORS/TrustedHost policies, and request body limits (`max_body_size=None`), and production exposes `/docs`.
- **Evidence:** `app/main.py:34-45`, `app/api/routes.py`, `deploy/nginx-data-centre-analyzer.conf`.
- **Technical Impact:** Unauthorized modification/deletion of SQLite history, DoS susceptibility, clickjacking/MIME risks, and open schema discovery in production.
- **Proposed Solution:**
  - Add configurable API key / bearer authentication dependency (`API_AUTH_TOKEN` or session/user auth) protecting mutating history routes (and optionally all `/api/*` routes when enabled in production).
  - Set `max_body_size=65536` on `FastAPI(...)` and `client_max_body_size 64k;` + `limit_req_zone` in Nginx (or `slowapi` in FastAPI).
  - Add security headers middleware (and Nginx headers) + `TrustedHostMiddleware` + `--proxy-headers`, move inline styles out of `index.html`, and disable `/docs`, `/redoc`, `/openapi.json` when `APP_ENV=production`.
- **Expected Benefit:** Production-grade perimeter protection against unauthorized writes, payload DoS, and browser attacks.
- **Implementation Priority:** Priority 1 — Critical.
- **Acceptance Criteria:** Unauthenticated `POST`/`DELETE /api/configurations` returns `401`/`403` when auth is enabled; oversized payloads return `413`; responses include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `CSP`; `/docs` returns `404` when `APP_ENV=production`.

---

### Priority 2 — High (Database Management, Async/Sync Execution, Error Handling, Logging, Health Checks & Dependencies)

#### P2.1: Fix Async Event-Loop Blocking & Eliminate Repeated `init_db()` Calls
- **Problem:** `async def` routes call synchronous `sqlite3`, and `get_connection()` invokes `init_db()` on every single query without closing the temporary init connection explicitly.
- **Evidence:** `app/api/routes.py:112, 208, 230, 263`, `app/database/db.py:32-50`.
- **Technical Impact:** Event-loop stalls under concurrent traffic and double connection/DDL overhead per request.
- **Proposed Solution:** Remove `init_db(db_path)` from `get_connection()` (relying on startup `lifespan()` initialization or an explicit `initialized_paths` guard), explicitly close connections via `contextlib.closing`, enable `PRAGMA journal_mode=WAL`, and either convert DB endpoints to synchronous `def` (so FastAPI executes them in AnyIO's worker threadpool) or adopt `aiosqlite`.
- **Expected Benefit:** Non-blocking concurrent API throughput and 50% reduction in SQLite connection overhead.
- **Implementation Priority:** Priority 2 — High.
- **Acceptance Criteria:** Each DB route opens exactly one connection without running `CREATE TABLE IF NOT EXISTS`; concurrent `/api/calculate` requests do not stall during simulated DB lock tests.

#### P2.2: Add Explicit SQLite Error Handling, Rollbacks, and Pagination
- **Problem:** `models.py` and `routes.py` lack `sqlite3.Error`/`OSError` handling, `get_connection()` lacks explicit rollback on error, and `GET /api/configurations` is unbounded.
- **Evidence:** `app/database/db.py:46-50`, `app/database/models.py:103`, `app/api/routes.py:208-289`.
- **Technical Impact:** Lock timeouts/IO errors return misleading `500` instead of `503`; unbounded table growth risks memory and latency degradation.
- **Proposed Solution:** Catch `sqlite3.Error` / `OSError` in persistence/route layer and map to HTTP `503 Service Unavailable` with structured logs; add `except Exception: conn.rollback(); raise` in `get_connection()`; add `limit: int = Query(50, ge=1, le=200)` and `offset: int = Query(0, ge=0)` plus total count to `GET /api/configurations`.
- **Expected Benefit:** Graceful degradation under storage errors and bounded $O(1)$ page-size responses.
- **Implementation Priority:** Priority 2 — High.
- **Acceptance Criteria:** Read-only or locked DB yields `503` on `POST`/`DELETE`; `GET /api/configurations?limit=10&offset=0` returns paginated results and accurate total count.

#### P2.3: Upgrade Production Health Check (`/health`) and Logging Configuration
- **Problem:** `/health` always returns HTTP `200` even when `db_ok=False`, `check_db_health()` tests only `SELECT 1` despite claiming writability, and `app.*` logging is unconfigured.
- **Evidence:** `app/api/routes.py:112-128`, `app/database/db.py:53-60`, `app/main.py:17`, `deploy/data-centre-analyzer.service:11`.
- **Technical Impact:** Load balancers continue routing to unhealthy instances; read-only DBs pass health probes; `INFO` logs in app modules are dropped.
- **Proposed Solution:** Return HTTP `503` from `GET /health` when `db_ok` is `False` (or separate `/health/live` and `/health/ready`); verify read+write in `check_db_health()` (e.g., `BEGIN IMMEDIATE; ROLLBACK;` when writable probe is needed); configure structured Python logging respecting `settings.log_level` with request correlation IDs and latency logging.
- **Expected Benefit:** Reliable container/ALB readiness probing and actionable production diagnostics.
- **Implementation Priority:** Priority 2 — High.
- **Acceptance Criteria:** Read-only or missing-permission SQLite DB triggers `503` on `/health` (`database_ok=false`); structured logs emit at configured `LOG_LEVEL`.

#### P2.4: Pin Dependencies, Separate Dev Requirements, and Fix `422` Compatibility
- **Problem:** `requirements.txt` mixes runtime/test packages with open-ended `>=` bounds, while code relies on `status.HTTP_422_UNPROCESSABLE_CONTENT`.
- **Evidence:** `requirements.txt:1-7`, `app/main.py:62`, `app/api/routes.py:145`, `pytest` `StarletteDeprecationWarning`.
- **Technical Impact:** Fresh installs against lower bounds (`fastapi==0.115.0`) fail with `AttributeError`; unpinned upgrades risk sudden breaking changes.
- **Proposed Solution:** Split `requirements.txt` (runtime) and `requirements-dev.txt` (`pytest`, `httpx`, `ruff`, `mypy`), generate a pinned lockfile (`pip-compile` / `uv.lock`), or set bounded version ranges (`fastapi>=0.120.0,<0.170.0`) matching `HTTP_422_UNPROCESSABLE_CONTENT` (or integer `422` / version-safe alias).
- **Expected Benefit:** Reproducible builds across local VM, CI, and AWS EC2.
- **Implementation Priority:** Priority 2 — High.
- **Acceptance Criteria:** Clean `.venv` install from pinned constraints installs deterministically and passes `pytest -v` without `AttributeError`.

---

### Priority 3 — Medium (Automated Testing, CI/CD, Containerization, Documentation & Maintainability)

#### P3.1: Expand Automated Regression & Concurrency Test Coverage
- **Problem:** Test suite lacks tests for extreme inputs (`>= 1e24`), sub-`0.0001 MW` precision, near-ideal classification (`1.00004`), partial IT breakdowns, tied comparisons, SQLite error handling, and frontend JS validation.
- **Evidence:** `tests/test_calculations.py`, `tests/test_validation.py`, `tests/test_api.py`.
- **Technical Impact:** Regressions in precision, error mapping, and UI validation go undetected.
- **Proposed Solution:** Add parameterized tests in `tests/` for all Phase 3 edge cases, SQLite read-only/lock mocks, `GET /api/configurations/{id}` (if added), pagination, and optional Playwright/Vitest suite for `app.js`.
- **Expected Benefit:** Prevents regression of every bug identified in this audit.
- **Implementation Priority:** Priority 3 — Medium.
- **Acceptance Criteria:** New regression suite achieves >95% branch coverage on `app/core/calculations.py`, `app/schemas.py`, `app/api/routes.py`, and `app/database/`.

#### P3.2: Add Containerization (`Dockerfile` / `docker-compose.yml`) and CI/CD Pipeline
- **Problem:** No `Dockerfile`, `.dockerignore`, or GitHub Actions CI workflow exists.
- **Evidence:** Repository root file listing (`find .`).
- **Technical Impact:** Manual EC2 setup is error-prone and code changes are unvalidated before merge.
- **Proposed Solution:** Add a slim non-root multi-stage `Dockerfile`, `.dockerignore`, and `.github/workflows/ci.yml` running `ruff`, `mypy`, `pytest`, and `pip-audit` on every push/PR.
- **Expected Benefit:** Portable builds and automated quality gates.
- **Implementation Priority:** Priority 3 — Medium.
- **Acceptance Criteria:** `docker build` produces a working image passing `/health`; CI workflow passes all checks on `main`.

#### P3.3: Resolve Code Duplication, Dead Code, and Documentation Drift
- **Problem:** `recommendations.py` duplicates `best`/`worst` selection; `models.py:get_configuration_by_id()` is unused; `docs/architecture.md` documents an outdated 14-column schema; `README.md` links to deleted `docs/viva_guide.md`.
- **Evidence:** `app/services/recommendations.py:176-177`, `app/database/models.py:108`, `docs/architecture.md:120-137`, `git status` (`D docs/viva_guide.md`).
- **Technical Impact:** Developer confusion and subtle divergence between duplicated comparison logic and docs.
- **Proposed Solution:** Expose `best_result`/`worst_result` or use `ComparisonResult` directly in `recommendations.py`; either expose `GET /api/configurations/{config_id}` or remove unused `get_configuration_by_id()`; update `docs/architecture.md` schema/file tree and `README.md` links; unify `422` JSON payload structure across Pydantic and domain `ValueError`s.
- **Expected Benefit:** Accurate documentation and single-source-of-truth domain logic.
- **Implementation Priority:** Priority 3 — Medium.
- **Acceptance Criteria:** Zero schema/file mismatches between `docs/architecture.md` and `app/`; zero dead links in `README.md`.

---

### Priority 4 — Future Enhancements (PostgreSQL, Migrations, Multi-Instance, Time-Series & Cloud-Native)

#### P4.1: PostgreSQL Support & Schema Migrations (Alembic)
- **Problem:** SQLite locks writers to a single EC2 host (`--workers 1`), lacks migrations (`CREATE TABLE IF NOT EXISTS` only), and stores metrics as `REAL`.
- **Evidence:** `app/database/db.py`, `deploy/data-centre-analyzer.service:11`.
- **Technical Impact:** Prevents multi-worker Uvicorn scaling, zero-downtime schema updates, and multi-AZ deployment.
- **Proposed Solution:** Introduce a storage repository interface supporting SQLite (local/dev) and PostgreSQL (`asyncpg` + SQLAlchemy/psycopg3 with `NUMERIC` exact types) managed by Alembic migrations.
- **Expected Benefit:** Horizontal scaling across multiple Uvicorn workers / ECS tasks / EC2 instances with Amazon RDS.
- **Implementation Priority:** Priority 4 — Future Enhancements.
- **Acceptance Criteria:** Alembic `upgrade head` cleanly initializes both SQLite and PostgreSQL schemas; multi-worker deployment passes concurrent write benchmarks.

#### P4.2: Automated Backups, Historical Energy (`kWh`) Time-Series & Telemetry Integration
- **Problem:** Only point-in-time instantaneous power snapshots exist; no automated DB backups, cost/carbon analytics, or telemetry ingestion exist.
- **Evidence:** `app/core/calculations.py:8`, `app/database/db.py`.
- **Technical Impact:** Limits longitudinal seasonal PUE analysis and disaster recovery.
- **Proposed Solution:** Add scheduled SQLite `.backup` -> S3 (or RDS automated snapshots), extend domain engine with timestamped energy-interval (`kWh`/`MWh`) calculations, optional tariff/$\text{CO}_2$ intensity metrics, CSV/PDF export, and Prometheus `/metrics` instrumentation.
- **Expected Benefit:** Production observability, disaster recovery, and true longitudinal PUE tracking.
- **Implementation Priority:** Priority 4 — Future Enhancements.
- **Acceptance Criteria:** Automated daily DB backup verifies restore integrity; time-series endpoint aggregates `kWh` PUE over configurable date windows.

---

## 23. Recommended Future Backend Architecture

To preserve project simplicity and avoid an unnecessary microservices rewrite, the recommended target state retains the **Modular Layered Monolith** while resolving every identified defect:

1. **Middleware & Security Perimeter:** Place **Nginx / AWS ALB (TLS 1.3)** in front of FastAPI configured with `AppBodyLimitMiddleware` (`64 KB`), `TrustedHostMiddleware`, `ProxyHeadersMiddleware`, security headers, rate limiting, conditional production `/docs` disabling, and token/session authentication.
2. **Unified Configuration & Logging (`app/config.py`, `app/logging.py`):** Introduce `pydantic-settings` (cached cleanly with dependency override support for tests) and structured JSON logging with request-ID middleware.
3. **Pure Decimal Pipeline (`app/schemas.py` -> `app/core/calculations.py`):** Remove intermediate `float` round-trips between `schemas.py`, `routes.py`, and `calculations.py`. Enforce finite physical upper bounds, eliminate premature 4-decimal IT rounding, and evaluate `classify_efficiency()` directly on unrounded `Decimal` PUE.
4. **Repository Abstraction & Non-Blocking Persistence (`app/database/`):** Move schema initialization strictly to startup/Alembic migrations, use `aiosqlite` (with `WAL` mode) for single-node deployments or async PostgreSQL (`asyncpg`) for multi-worker/multi-instance cloud deployments, wrap DB errors into `503` responses, and paginate history queries (`limit`/`offset`).
5. **Readiness Probes (`GET /health`):** Expose real HTTP `200`/`503` readiness status checking both DB readability and writability.

---

## 24. Mermaid Architecture Diagrams

> **Diagram Legend:** Components in solid rectangles/cylinders represent **Existing** implemented modules; components tagged `[PROPOSED]` or inside dashed `Proposed` subgraphs represent **Proposed** architectural improvements.

### Diagram 1: Existing Backend Architecture

```mermaid
flowchart LR
    Browser["User Browser (HTML5 / JS ES Modules / Chart.js v4.4.6)"]
    Nginx["Optional Nginx (:80 -> :8000) [EXISTING]"]
    Uvicorn["Uvicorn ASGI Server (--workers 1) [EXISTING]"]
    FastAPI["FastAPI App (app/main.py) [EXISTING]"]
    Static["StaticFiles (/static) [EXISTING]"]
    Routes["APIRouter & Jinja2 (app/api/routes.py) [EXISTING]"]
    Schemas["Pydantic v2 Schemas (app/schemas.py) [EXISTING]"]
    Calc["Calculation Engine (app/core/calculations.py) [EXISTING]"]
    Recs["Recommendation Service (app/services/recommendations.py) [EXISTING]"]
    DB["SQLite Sync DAL (app/database/db.py & models.py) [EXISTING]"]
    SQLite[("Local SQLite DB (data/configurations.db) [EXISTING]")]
    Config["Env Settings (app/config.py) [EXISTING]"]

    Browser -->|"HTTP :80"| Nginx
    Nginx -->|"Proxy :8000"| Uvicorn
    Browser -->|"Direct HTTP :8000"| Uvicorn
    Uvicorn --> FastAPI
    FastAPI --> Static
    FastAPI --> Routes
    Config -->|"get_settings()"| FastAPI
    Config -->|"get_settings()"| Routes
    Routes -->|"Validate Payload"| Schemas
    Routes -->|"Float Mapping + Calc"| Calc
    Routes -->|"Generate Advice"| Recs
    Recs -.->|"Imports Result Types"| Calc
    Routes -->|"Blocking Sync Calls"| DB
    DB -->|"Repeated init_db + Query"| SQLite
```

### Diagram 2: Application Startup Lifecycle

```mermaid
sequenceDiagram
    participant Launcher as "run.py / systemd Uvicorn [EXISTING]"
    participant Config as "app/config.py [EXISTING]"
    participant Main as "app/main.py [EXISTING]"
    participant DB as "app/database/db.py [EXISTING]"
    participant File as "data/configurations.db [EXISTING]"

    Launcher->>Main: "Import app.main:app"
    Main->>Config: "Import time: load_dotenv(.env)"
    Main->>Main: "create_app()"
    Main->>Config: "get_settings() (bakes FastAPI title)"
    Main->>Main: "Mount /static + include_router + error handlers"
    Launcher->>Main: "Start ASGI Lifespan"
    Main->>Config: "get_settings() (lifespan check)"
    alt ENABLE_HISTORY_DB == true
        Main->>DB: "init_db(settings.database_path)"
        DB->>File: "mkdir parent + CREATE TABLE IF NOT EXISTS"
    else ENABLE_HISTORY_DB == false
        Main->>Main: "Skip DB initialization"
    end
    Main-->>Launcher: "Yield (Ready to accept HTTP requests)"
```

### Diagram 3: API Request-Processing Flow

```mermaid
flowchart TD
    Req["Incoming HTTP Request"] --> RouteMatch{"Route Type [EXISTING]"}
    RouteMatch -->|"GET /static/*"| StaticSrv["StaticFiles Middleware [EXISTING]"]
    RouteMatch -->|"GET /"| Jinja["Jinja2 TemplateResponse index.html [EXISTING]"]
    RouteMatch -->|"GET /health"| Health["check_db_health() -> Always HTTP 200 [EXISTING]"]
    RouteMatch -->|"POST /api/calculate or /api/compare"| Pydantic["Pydantic v2 Validation (app/schemas.py) [EXISTING]"]
    RouteMatch -->|"GET/POST/DELETE /api/configurations"| DBEnable{"ENABLE_HISTORY_DB? [EXISTING]"}

    Pydantic -->|"Validation Fails"| Err422["validation_exception_handler -> HTTP 422 [EXISTING]"]
    Pydantic -->|"Valid"| MapFloat["_to_calculation_input() float mapping [EXISTING]"]
    MapFloat --> CoreCalc["calculate_power_metrics() / compare_configurations() [EXISTING]"]
    CoreCalc -->|"ValueError"| Http422["HTTPException -> HTTP 422 [EXISTING]"]
    CoreCalc -->|"decimal.InvalidOperation (e.g. >= 1e24)"| Err500["unhandled_exception_handler -> HTTP 500 [EXISTING]"]
    CoreCalc -->|"Success"| RecEngine["generate_recommendations() [EXISTING]"]
    RecEngine --> Json200["Serialize JSON Response HTTP 200 [EXISTING]"]

    DBEnable -->|"False (GET)"| Empty200["HTTP 200 enabled=false [EXISTING]"]
    DBEnable -->|"False (POST/DELETE)"| Err503["HTTPException -> HTTP 503 [EXISTING]"]
    DBEnable -->|"True"| SyncSQLite["Sync sqlite3 CRUD on Event Loop [EXISTING]"]
    SyncSQLite -->|"sqlite3.Error"| Err500
    SyncSQLite -->|"Success"| CRUDResp["HTTP 200 / 201 / 404 [EXISTING]"]
```

### Diagram 4: Calculation and Recommendation Flow

```mermaid
flowchart TD
    In["CalculationInput (floats from routes.py) [EXISTING]"] --> UnitCheck{"Unit in kW, MW, W? [EXISTING]"}
    UnitCheck -->|"No"| RaiseVal["Raise ValueError -> 422 [EXISTING]"]
    UnitCheck -->|"Yes"| ResolveIT["resolve_it_equipment_power() [EXISTING]"]
    ResolveIT -->|"Premature 4-decimal round"| ITFloat["Rounded IT, Servers, Storage, Net floats [EXISTING]"]
    ITFloat --> ToDec["Convert to Decimal & Validate Total >= IT + Cooling [EXISTING]"]
    ToDec --> Math["Compute other_dec, pue_dec = total/it, dcie_dec = it/total*100 [EXISTING]"]
    Math --> RoundOut["_round_decimal(..., 4 / 2) [EXISTING]"]
    RoundOut -->|"Value >= 1e24"| Crash["decimal.InvalidOperation -> HTTP 500 [EXISTING]"]
    RoundOut -->|"Success"| Classify["classify_efficiency(rounded_pue) [EXISTING]"]
    Classify --> Result["CalculationResult Dataclass [EXISTING]"]
    Result --> RecService["generate_recommendations(result) [EXISTING]"]
    RecService --> TierRule["1. Efficiency Tier Card [EXISTING]"]
    RecService --> CoolRule["2. Cooling Share (>=30%, >=20%, ==0) [EXISTING]"]
    RecService --> OtherRule["3. Other Share (>=15%, >=10%) [EXISTING]"]
    RecService --> ITRule["4. Dominant IT Consumer (if 3 fields non-None) [EXISTING]"]
    RecService --> CmpPrompt["5. Scenario Comparison Prompt [EXISTING]"]
```

### Diagram 5: Database Interaction Flow

```mermaid
sequenceDiagram
    participant Route as "async def Route (app/api/routes.py) [EXISTING]"
    participant Models as "app/database/models.py [EXISTING]"
    participant DB as "app/database/db.py [EXISTING]"
    participant Disk as "SQLite File (data/configurations.db) [EXISTING]"

    Note over Route,Disk: "Blocking execution runs directly on FastAPI asyncio event loop"
    Route->>Models: "list_configurations / create_configuration / delete_configuration"
    Models->>DB: "with get_connection(db_path) as conn"
    DB->>DB: "Calls init_db(db_path) EVERY TIME"
    DB->>Disk: "mkdir + Open Conn #1 + CREATE TABLE IF NOT EXISTS + commit"
    Note over DB,Disk: "Conn #1 relies on GC (no explicit close)"
    DB->>Disk: "Open Conn #2 (journal_mode=delete, busy_timeout=5000)"
    Models->>Disk: "Execute parameterized SQL (SELECT * / INSERT / DELETE)"
    alt sqlite3.Error occurs
        Models--xRoute: "Uncaught sqlite3.Error bubbles to HTTP 500 handler"
    else Query succeeds
        DB->>Disk: "conn.commit() + conn.close()"
        Models-->>Route: "Return list[dict] / dict / bool"
    end
```

### Diagram 6: Proposed Improved Backend Architecture

```mermaid
flowchart LR
    Browser["User Browser (Strict CSP, Validated Decimal JS)"]
    LB["Nginx / AWS ALB (TLS 1.3, Rate Limit, 64KB Cap) [PROPOSED]"]
    Uvicorn["Uvicorn Multi-Worker (--proxy-headers) [PROPOSED]"]

    subgraph App["FastAPI Modular Monolith (app/)"]
        MW["Middleware: BodyLimit, TrustedHost, SecurityHeaders, RequestID [PROPOSED]"]
        Auth["Auth Dependency (API Key / Bearer Token) [PROPOSED]"]
        Routes["APIRouter (Paginated History, HTTP 503 Health, Prod Docs Off) [PROPOSED]"]
        Schemas["Pydantic v2 Schemas (Bounded Decimal Outputs) [PROPOSED]"]
        Core["Pure Decimal Core Engine (No Premature Rounding, Exact Classification) [PROPOSED]"]
        Recs["Recommendation Engine (Shared Best/Worst Logic) [PROPOSED]"]
        Repo["Async Repository Interface + Alembic Migrations [PROPOSED]"]
    end

    SQLiteWAL[("SQLite WAL via aiosqlite (Single-Node Dev/Lite) [PROPOSED]")]
    Postgres[("Amazon RDS PostgreSQL + Backups (Multi-Instance Prod) [PROPOSED]")]
    Logs["Structured JSON Logging & Metrics [PROPOSED]"]

    Browser -->|"HTTPS :443"| LB
    LB -->|"HTTP :8000"| Uvicorn
    Uvicorn --> MW
    MW --> Auth
    Auth --> Routes
    Routes --> Schemas
    Schemas -->|"Exact Decimal DTO"| Core
    Core --> Recs
    Routes --> Repo
    Repo -->|"Single-Node"| SQLiteWAL
    Repo -->|"Scaled Prod"| Postgres
    MW --> Logs
    Repo --> Logs
```

---

## 25. Final Technical Conclusion

The **Data Centre Efficiency Analyzer** backend possesses a clean, understandable modular monolithic design that cleanly separates HTTP endpoints, Pydantic contracts, `Decimal`-based domain calculations, deterministic advice, and optional SQLite storage. Its baseline behavior satisfies core specification scenarios (`500 / 200 / 800 kW -> PUE 1.60, DCiE 62.5%`), neutralizes SQL injection and DOM XSS, and passes all 31 existing automated tests cleanly against isolated temporary databases.

To graduate from an academic demonstration prototype to a resilient, production-ready service on AWS, the engineering team should preserve the existing modular monolithic structure and execute **Priority 1** and **Priority 2** remediations before internet exposure: bounding numeric inputs to eliminate `decimal.InvalidOperation` HTTP `500` crashes, retaining exact `Decimal` precision through `resolve_it_equipment_power()` and `classify_efficiency()`, aligning frontend float checks with backend `Decimal`, enforcing authentication/rate limiting/security headers, offloading SQLite from the asyncio event loop while removing repeated `init_db()` calls, adding pagination and `sqlite3.Error -> 503` handling, pinning dependencies, and returning real HTTP `503` readiness signals from `/health`.
