# Comprehensive Project Analysis Report: Data Centre Efficiency Analyzer

**Audit Date:** 2026-11-25  
**Repository:** `data-centre-efficiency-analyzer` (`main` @ `1106dd2`)  
**Scope:** End-to-end discovery, architecture, business logic (PUE/DCiE), API/data, code quality, security, QA/testing, Docker, AWS deployment readiness, performance, UI/UX, dependencies, documentation, and prioritized roadmap.  
**Audit Posture:** Read-only inspection and non-destructive in-memory / isolated test verification. Zero application source code, configuration, database, or AWS resources were modified.

---

## 1. Executive Summary

The **Cloud-Based Data Centre Power Consumption and Efficiency Analyzer** is a modular, lightweight, single-node full-stack web application built with **Python 3.14.4 / FastAPI**, **Pydantic v2**, **Vanilla ES-Module JavaScript**, **HTML5/CSS3**, **Chart.js v4.4.6**, and optional standard-library **SQLite (`sqlite3`)** persistence.

Overall, the codebase is unusually clean, readable, and well-structured for an academic/early-stage engineering project. It implements exact `decimal.Decimal` arithmetic for core **Power Usage Effectiveness (PUE)**, **Data Centre Infrastructure Efficiency (DCiE)**, and **Other Facility Power** calculations on the backend (`app/core/calculations.py`), enforces strict mathematical invariants (`IT > 0`, `Cooling >= 0`, `Total >= IT + Cooling`, `extra="forbid"` against client-supplied PUE/DCiE overrides), provides interactive single-configuration and multi-configuration Chart.js analytics, uses safe DOM APIs (`textContent`/`createElement`) with parameterized SQL queries, and includes a passing **31-test** `pytest` suite.

At the same time, the audit uncovered **several concrete defects and production-readiness gaps**:

- **Confirmed Backend HTTP 500 Bug (`decimal.InvalidOperation`):** Submitting extreme finite values such as `total_facility_power = 1e308` with `it_equipment_power = 1` passes Pydantic schema validation (`math.isfinite` is `True`) and crashes `app/core/calculations.py:_round_decimal()` with an unhandled `decimal.InvalidOperation`, verified to return HTTP `500` on `POST /api/calculate`.
- **Confirmed Sub-`0.0001` Rounding Distortion in `resolve_it_equipment_power()`:** Rounding resolved IT power to 4 decimal places (`_round_decimal(..., 4)`) before calculating metrics turns valid small megawatt inputs (e.g., `0.00004 MW = 40 W`) into `0.0`, triggering a false `ValueError` (`422`), and rounds `0.00006 MW` up to `0.0001 MW`, causing false `Total < IT + Cooling` rejections.
- **Confirmed Client-Side IEEE-754 Validation Bug:** While the backend uses `Decimal` specifically to handle `0.1 + 0.2 = 0.3` (tested in `tests/test_calculations.py`), the frontend (`app/static/js/app.js` lines 199 and 767) evaluates `if (total < itPower + cooling)` in raw JavaScript `Number` (`0.1 + 0.2 === 0.30000000000000004`), causing the UI to reject valid inputs such as `0.1 MW` IT + `0.2 MW` cooling + `0.3 MW` total before calling the API.
- **Confirmed Near-Ideal Tier Misclassification:** `calculate_power_metrics()` rounds `pue` to 4 decimal places (`1.00004 -> 1.0`) before calling `classify_efficiency(pue)`, misclassifying non-ideal facilities with small positive overhead (e.g., `1000.04 / 1000`) as `"Theoretical Ideal"`.
- **Missing Containerization, CI/CD, Authentication, and Production Hardening:** There is no `Dockerfile`, `docker-compose.yml`, `.dockerignore`, GitHub Actions workflow, authentication, rate limiting, CORS policy, security headers, TLS termination, or unhandled `sqlite3.Error` route mapping.
- **Working-Tree Documentation Drift:** `docs/viva_guide.md` is currently deleted (`D docs/viva_guide.md`) in the local Git working tree despite still being linked from `README.md`, and `docs/architecture.md` contains an outdated SQLite schema definition (`name` instead of `configuration_name`, missing 4 columns) and omits `api.js`, `charts.js`, `chart.umd.min.js`, and `deploy/`.

---

## 2. Project Overview

| Attribute | Observed Implementation |
|---|---|
| **Project Name** | Cloud-Based Data Centre Power Consumption and Efficiency Analyzer |
| **Directory** | `data-centre-efficiency-analyzer` |
| **Repository Remote** | `https://github.com/ranitadhikari2023/cloud-data-centre-efficiency-analyzer.git` |
| **Git Branch / HEAD** | `main` (`1106dd2`, single initial commit dated `2026-11-24`) |
| **Target Domain** | Data centre electrical power breakdown, PUE/DCiE benchmarking, multi-scenario comparison, and rule-based efficiency guidance |
| **Runtime Environment** | Ubuntu Linux (Python `3.14.4` in `.venv`), deployable to AWS EC2 (`systemd` + optional Nginx reverse proxy) |
| **Primary Users** | Academic evaluators, students, and data centre operators analyzing point-in-time power snapshots |

### Implementation Status Summary

| Capability Area | Status | Notes |
|---|---|---|
| Instantaneous Power-Based PUE & DCiE Engine | **Implemented** | Exact `Decimal` calculation in `app/core/calculations.py` (`kW`, `MW`, `W`) |
| IT Subsystem Breakdown (Servers/Storage/Networking) | **Implemented** | Supports breakdown or direct IT power toggle |
| Multi-Configuration Side-by-Side Comparison | **Implemented** | 2–20 named configurations with consistent unit enforcement |
| Interactive Charts (`Chart.js`) | **Implemented** | 4 local Chart.js v4.4.6 visualizations (`IT vs Cooling`, `Distribution`, `PUE`, `DCiE`) |
| Rule-Based Recommendations | **Implemented** | Deterministic advice in `app/services/recommendations.py` |
| Optional SQLite Configuration History | **Implemented** | Toggleable via `ENABLE_HISTORY_DB`; stdlib `sqlite3` |
| AWS EC2 Service & Nginx Templates | **Partially Implemented** | Sample `systemd` and HTTP-only Nginx configs in `deploy/`; no TLS/IaC |
| Energy-Based Time-Series (`kWh`/`MWh`, historical trends) | **Missing** | Only instantaneous power snapshots (`kW`, `MW`, `W`) supported |
| Docker / Containerization | **Missing** | No `Dockerfile`, `docker-compose.yml`, or `.dockerignore` |
| CI/CD Pipeline | **Missing** | No `.github/workflows/` or automated build/test/lint pipeline |
| Authentication / Authorization / Rate Limiting | **Missing** | All UI/API routes and SQLite CRUD endpoints are unauthenticated |
| Frontend Automated Tests & E2E Tests | **Missing** | Only backend/API tests in `tests/` |

---

## 3. Project Objectives and Scope

Based on `README.md`, `app/main.py`, and the implemented codebase, the project targets six core objectives:

1. **Accurate Efficiency Calculation:** Compute **PUE**, **DCiE (%)**, **Other Facility Power**, and subsystem percentages without IEEE-754 drift.
2. **Physical & Unit Consistency:** Enforce single-unit consistency (`kW`, `MW`, or `W`), positive IT load, non-negative cooling, and `Total Facility Power >= IT + Cooling`.
3. **Interactive Monitoring Dashboard:** Render live KPI cards, plain-English interpretations, and efficiency tier badges (`Theoretical Ideal`, `Very Efficient`, `Efficient`, `Moderate`, `Inefficient`).
4. **Configuration Benchmarking:** Compare 2–20 named configurations simultaneously, identify best/worst setups, calculate power savings at equal IT loads, and plot comparative bar charts.
5. **Deterministic Guidance:** Generate non-ML, threshold-driven recommendations directly from observed inputs and computed metrics.
6. **Lightweight Persistence & EC2 Portability:** Optionally store evaluated snapshots in local SQLite (`ENABLE_HISTORY_DB=true|false`) and deploy economically on a single AWS EC2 Ubuntu instance.

**Explicit Scope Boundaries (Not Implemented):**
- No live hardware/telemetry ingestion (SNMP, IPMI, Redfish, smart PDUs, or CloudWatch metrics).
- No cumulative energy (`kWh`/`MWh`) aggregation over time intervals.
- No electricity tariff cost or carbon-intensity ($\text{CO}_2$) estimation.
- No multi-user accounts, RBAC, or multi-node distributed database support.

---

## 4. Technology Stack

All versions below were directly observed in `requirements.txt`, `.venv`, and `app/static/assets/chart.umd.min.js`:

| Layer | Technology | Declared Constraint | Installed / Observed Version | Purpose |
|---|---|---|---|---|
| **Language** | Python | `3.10+` (README) | `3.14.4` (`.venv`) | Backend runtime |
| **Web Framework** | FastAPI | `>=0.115.0` | `0.165.0` (Starlette `1.10.0`) | REST API, OpenAPI/Swagger, static & HTML serving |
| **ASGI Server** | Uvicorn (`[standard]`) | `>=0.32.0` | `0.54.0` (`uvloop`, `httptools`, `watchfiles`, `websockets`) | ASGI HTTP server |
| **Validation** | Pydantic v2 | `>=2.10.0` | `2.14.4` (`pydantic_core 2.50.5`) | Schema validation and serialization |
| **Templating** | Jinja2 | `>=3.1.4` | `3.1.6` | Renders `app/templates/index.html` |
| **Config Loader** | `python-dotenv` | `>=1.0.1` | `1.2.4` | Loads `.env` into `os.environ` |
| **Database** | SQLite (`sqlite3`) | Python stdlib | Built-in (`sqlite3`) | Optional local configuration history |
| **Frontend UI** | HTML5 + CSS3 + Vanilla JS | N/A | ES Modules (`<script type="module">`) | Single-page interactive dashboard |
| **Visualization** | Chart.js (UMD) | Bundled locally | `4.4.6` (`@kurkle/color v0.3.2`) | 4 responsive analytics charts |
| **Testing** | `pytest` + `httpx` | `>=8.3.0` / `>=0.27.0` | `9.2.0` / `0.28.1` | Unit, validation, and FastAPI `TestClient` tests |
| **Deployment** | `systemd` + Nginx (optional) | Ubuntu Linux | Unit & conf templates in `deploy/` | Process supervision & reverse proxying on EC2 |

---

## 5. Complete Project Directory Structure

Excluded transient caches (`.git/`, `.venv/`, `__pycache__/`, `.pytest_cache/`):

```text
data-centre-efficiency-analyzer/
├── .env.example                           # Environment variable template (12 lines)
├── .gitignore                             # Excludes .venv, .env, *.db, data/, caches (40 lines)
├── README.md                              # Project documentation & API summary (244 lines)
├── requirements.txt                       # Python dependencies (7 lines)
├── run.py                                 # Uvicorn development/runtime entry point (21 lines)
├── app/
│   ├── __init__.py                        # Package marker (1 line)
│   ├── config.py                          # Env configuration dataclasses & parsers (63 lines)
│   ├── main.py                            # FastAPI factory, lifespan DB init, handlers (84 lines)
│   ├── schemas.py                         # Pydantic v2 models & validators (320 lines)
│   ├── api/
│   │   ├── __init__.py                    # API package marker (1 line)
│   │   └── routes.py                      # HTML & JSON REST routes (289 lines)
│   ├── core/
│   │   ├── __init__.py                    # Core package marker (1 line)
│   │   └── calculations.py                # Decimal PUE/DCiE engine & comparison logic (333 lines)
│   ├── database/
│   │   ├── __init__.py                    # Database package marker (1 line)
│   │   ├── db.py                          # SQLite schema DDL, connections & health check (60 lines)
│   │   └── models.py                      # SQLite CRUD functions (125 lines)
│   ├── services/
│   │   ├── __init__.py                    # Services package marker (1 line)
│   │   └── recommendations.py             # Deterministic recommendation engine (244 lines)
│   ├── templates/
│   │   └── index.html                     # Single-page dashboard template (499 lines)
│   └── static/
│       ├── assets/
│       │   └── chart.umd.min.js           # Vendored Chart.js v4.4.6 UMD bundle (205,889 bytes)
│       ├── css/
│       │   └── styles.css                 # Responsive CSS3 design system (823 lines)
│       └── js/
│           ├── api.js                     # Fetch API JSON client wrapper (64 lines)
│           ├── app.js                     # Main UI state & event controller (807 lines)
│           └── charts.js                  # Chart.js lifecycle & configuration manager (214 lines)
├── data/                                  # Runtime directory (gitignored)
│   └── configurations.db                  # Local SQLite DB file (12,288 bytes, 0 rows)
├── deploy/
│   ├── data-centre-analyzer.service       # Systemd service unit for AWS EC2 (18 lines)
│   └── nginx-data-centre-analyzer.conf    # Nginx port-80 reverse proxy config (16 lines)
├── docs/
│   ├── architecture.md                    # Architecture & DB schema notes (139 lines)
│   └── deployment.md                      # AWS EC2 deployment manual (164 lines)
│   └── [viva_guide.md]                    # Tracked in HEAD (90 lines), deleted in working tree
└── tests/
    ├── __init__.py                        # Tests package marker (1 line)
    ├── test_api.py                        # FastAPI endpoint & SQLite integration tests (235 lines)
    ├── test_calculations.py               # Core math & threshold tests (193 lines)
    └── test_validation.py                 # Boundary & invalid payload tests (180 lines)
```

**Major Directory Purposes:**
- `app/`: Application package containing configuration, FastAPI routing, business math, recommendation services, SQLite repository, Jinja2 templates, and static assets.
- `app/core/`: Pure domain calculation engine (`calculations.py`), decoupled from HTTP and SQLite.
- `app/services/`: Deterministic recommendation generator (`recommendations.py`).
- `app/database/`: Standard-library `sqlite3` schema initialization and CRUD access.
- `app/templates/` & `app/static/`: Server-served single-page dashboard UI, modular JS, and vendored Chart.js.
- `deploy/`: Production Ubuntu EC2 `systemd` and Nginx templates.
- `docs/`: Technical architecture and deployment documentation.
- `tests/`: Automated `pytest` test suite.
- `data/`: Ignored runtime directory holding `configurations.db`.

---

## 6. File and Module Responsibilities

| File / Entry Point | Primary Responsibilities & Key Symbols |
|---|---|
| `run.py` | **Local Entry Point.** `main()` calls `get_settings()` and launches `uvicorn.run("app.main:app", ...)` with `reload=(settings.app_env == "development")`. |
| `app/config.py` | **Configuration Management.** Loads `.env` via `load_dotenv(..., override=False)` at import time; exposes frozen `Settings` dataclass and `get_settings()`, `_parse_bool()`, `_parse_int()`. |
| `app/main.py` | **ASGI Entry Point (`app`).** `create_app()` initializes `FastAPI`, mounts `/static`, attaches `router`, configures `lifespan` DB startup (`init_db`), and registers handlers for `RequestValidationError`, `HTTPException`, and `Exception`. |
| `app/schemas.py` | **API Contracts & Input Validation.** Defines `PowerUnit`, finite-number validators (`_coerce_finite_float`, `_validate_non_negative`, `_validate_positive`), `PowerCalculationRequest`, `PowerCalculationResponse`, `NamedConfigurationInput`, `CompareConfigurationsRequest`, `CompareConfigurationsResponse`, `SavedConfigurationItem`, `ConfigurationListResponse`, `DeleteConfigurationResponse`, `HealthResponse`. |
| `app/api/routes.py` | **HTTP & REST Controller.** Defines `router` with 7 routes (`/`, `/health`, `POST /api/calculate`, `POST /api/compare`, `GET/POST /api/configurations`, `DELETE /api/configurations/{config_id}`) and mappers `_to_calculation_input()` and `_to_calculation_response()`. |
| `app/core/calculations.py` | **Calculation Engine.** Defines `ALLOWED_POWER_UNITS`, `CalculationInput`, `CalculationResult`, `ComparisonResult`, `EfficiencyClassification`, `_to_decimal()`, `_round_decimal()`, `classify_efficiency()`, `resolve_it_equipment_power()`, `calculate_power_metrics()`, and `compare_configurations()`. |
| `app/services/recommendations.py` | **Advisory Service.** Defines `Recommendation`, `generate_recommendations()`, and `generate_comparison_recommendations()` using strictly threshold-driven rules on computed metrics. |
| `app/database/db.py` | **SQLite Connection & DDL.** Defines `CREATE_CONFIGURATIONS_TABLE_SQL`, `init_db()`, `get_connection()`, and `check_db_health()`. |
| `app/database/models.py` | **SQLite Repository.** Defines `_row_to_dict()`, `create_configuration()`, `list_configurations()`, `get_configuration_by_id()` (unused), and `delete_configuration()`. |
| `app/templates/index.html` | **Frontend Shell.** Single-page HTML5 layout housing Dashboard KPIs, Calculator form, Explanations/Thresholds, Recommendations, 4 Chart.js canvases, Comparison form/table, and SQLite History table. |
| `app/static/js/api.js` | **HTTP Client.** `requestJson()` wrapper over `fetch()`, exposing `fetchHealth()`, `calculateEfficiency()`, `compareConfigurations()`, `listSavedConfigurations()`, `saveConfiguration()`, and `deleteSavedConfiguration()`. |
| `app/static/js/charts.js` | **Chart Manager.** Maintains 4 Chart.js instances (`chartInstances`) and exports `updateSingleCharts()` and `updateComparisonCharts()`. |
| `app/static/js/app.js` | **Frontend Controller.** Manages client `state`, preset scenarios (`SAMPLE_CONFIGURATIONS`), input parsing, DOM rendering, event bindings, and initial `init()` bootstrap (`Promise.all`). |
| `app/static/css/styles.css` | **Presentation Layer.** CSS custom properties, responsive grids (4-col -> 2-col -> 1-col), tier badges, alerts, and table responsiveness. |
| `deploy/data-centre-analyzer.service` | **Production Service Entry Point.** `systemd` unit running Uvicorn (`--host 0.0.0.0 --port 8000 --workers 1`) as user `ubuntu`. |
| `deploy/nginx-data-centre-analyzer.conf` | **Reverse Proxy Config.** Optional Nginx port-80 proxy passing `/` to `http://127.0.0.1:8000`. |

---

## 7. Existing System Architecture

### 7.1 Overall Architecture
The application follows a **monolithic, modular three-layer web architecture**:

1. **Presentation Layer (Browser):** Server-rendered HTML5 shell (`index.html`) hydrated on load by Vanilla ES-Module JavaScript (`app.js`, `api.js`, `charts.js`) and Chart.js (`chart.umd.min.js`), communicating asynchronously over JSON/HTTP (`fetch`) on the same origin.
2. **Application & API Layer (FastAPI):** `app/main.py` initializes FastAPI, mounts static files at `/static`, normalizes validation/HTTP/500 errors into JSON, and routes API requests to `app/api/routes.py` backed by Pydantic v2 validation in `app/schemas.py`.
3. **Domain & Persistence Layer:**
   - **Pure Domain Core (`app/core/calculations.py`):** Performs `Decimal` arithmetic for PUE, DCiE, shares, classification, and multi-configuration aggregation.
   - **Rule Engine (`app/services/recommendations.py`):** Produces deterministic guidance from `CalculationResult` and `ComparisonResult`.
   - **Optional Local Persistence (`app/database/db.py`, `models.py`):** Stores snapshots in a local SQLite database file (`data/configurations.db`) when `ENABLE_HISTORY_DB=true`.

### 7.2 Component Communication & Infrastructure Dependencies
- **Frontend ↔ Backend:** Same-origin JSON over HTTP (`GET /`, `GET /health`, `POST /api/calculate`, `POST /api/compare`, `GET/POST/DELETE /api/configurations`).
- **Backend ↔ Domain/Persistence:** Direct in-process Python function calls (`routes.py` -> `calculations.py` -> `recommendations.py`, and `routes.py` -> `models.py` -> `db.py` -> `sqlite3`).
- **External Integrations:** **None.** Chart.js is vendored locally (`app/static/assets/chart.umd.min.js`), so the application has zero runtime internet or third-party API dependencies (even Google Fonts are avoided; `styles.css` uses system font fallbacks `"Inter", -apple-system, ...`).

---

## 8. Architecture Diagram (Mermaid)

The diagram below depicts **only components that exist in the current implementation** (no unimplemented AWS services, caches, or auth layers are included):

```mermaid
flowchart LR
    User["User Browser (HTML5 / CSS3)"]
    JS["Frontend ES Modules (app.js, api.js, charts.js + Chart.js v4.4.6)"]
    Uvicorn["Uvicorn ASGI Server (run.py / systemd)"]
    Nginx["Optional Nginx Reverse Proxy (:80 -> :8000)"]
    FastAPI["FastAPI App (app/main.py)"]
    Routes["API Router & Jinja2 (app/api/routes.py)"]
    Schemas["Pydantic v2 Schemas (app/schemas.py)"]
    Calc["Calculation Engine (app/core/calculations.py)"]
    Recs["Recommendation Service (app/services/recommendations.py)"]
    DBLayer["SQLite Repository (app/database/models.py & db.py)"]
    SQLite[("Local SQLite File (data/configurations.db)")]

    User -->|"HTTP :80 (optional)"| Nginx
    Nginx -->|"Proxy HTTP :8000"| Uvicorn
    User -->|"Direct HTTP :8000"| Uvicorn
    Uvicorn --> FastAPI
    FastAPI -->|"GET / & /static/*"| User
    User --> JS
    JS -->|"fetch() JSON REST"| FastAPI
    FastAPI --> Routes
    Routes -->|"Validates Payloads"| Schemas
    Routes -->|"CalculationInput"| Calc
    Routes -->|"CalculationResult / ComparisonResult"| Recs
    Routes -->|"Optional CRUD (ENABLE_HISTORY_DB=true)"| DBLayer
    DBLayer -->|"sqlite3 stdlib"| SQLite
```

---

## 9. Application Execution Flow

From opening the application URL to rendering efficiency metrics:

1. **Server Startup:** `run.py` (or `uvicorn app.main:app` in `deploy/data-centre-analyzer.service`) loads `app.main:app`. `create_app()` reads `Settings` for the FastAPI title, mounts `/static`, attaches `router`, and registers exception handlers. On ASGI startup, `lifespan()` calls `init_db(settings.database_path)` if `ENABLE_HISTORY_DB=true`.
2. **Initial Page Load (`GET /`):** `serve_dashboard()` renders `app/templates/index.html` with `{{ app_name }}` and hardcoded baseline KPI markup (`PUE 1.60`, `DCiE 62.5%`, `800 kW`). The browser loads `/static/css/styles.css`, `/static/assets/chart.umd.min.js`, and `/static/js/app.js` (which imports `api.js` and `charts.js`).
3. **Frontend Bootstrap (`init()`):** `app.js` binds DOM listeners, syncs `.unit-label` / `.cmp-unit-label` spans, and launches four concurrent requests via `Promise.all(...)`:
   - `GET /health` -> updates `#health-pill` (`API Healthy • SQLite Ready` or `History Disabled` / `DB Error`).
   - `POST /api/calculate` (with pre-populated `350 / 100 / 50` IT, `200` cooling, `800` total) -> updates KPI cards, explanations, single-config recommendations, and Charts 1 & 2.
   - `POST /api/compare` (with `SAMPLE_CONFIGURATIONS` A, B, C) -> renders comparison summary banner, table, comparative recommendations, and Charts 3 & 4.
   - `GET /api/configurations` -> populates SQLite History table (or disables "Save to History" if `enabled: false`).
4. **User Calculation:** User edits inputs and submits `#calculator-form`. `buildCalculatorPayload()` validates client-side, calls `POST /api/calculate`, FastAPI validates via `PowerCalculationRequest`, computes via `calculate_power_metrics()`, attaches `generate_recommendations()`, and returns `PowerCalculationResponse` (`200 OK`). `renderCalculationResult()` updates DOM and redraws Charts 1 & 2.
5. **User Comparison / Persistence:** Adding a config triggers `POST /api/compare`; clicking **Save to History** triggers `POST /api/configurations` (`201 Created`) and reloads `GET /api/configurations`; clicking **Delete** calls `DELETE /api/configurations/{id}` and reloads history.

---

## 10. Frontend Architecture Analysis

### Strengths
- **Clean Module Split:** HTTP transport (`api.js`), Chart.js management (`charts.js`), and UI orchestration (`app.js`) are cleanly separated without a heavy bundler or build step.
- **Offline Reliability:** Chart.js v4.4.6 (`205,889` bytes) is vendored in `app/static/assets/chart.umd.min.js` rather than loaded from a third-party CDN.
- **XSS-Safe DOM Manipulation:** `app.js` consistently uses `textContent`, `document.createTextNode()`, `document.createElement()`, and `replaceChildren()` instead of `innerHTML`, neutralizing stored/reflected DOM XSS from `configuration_name` or server errors.
- **Consistent Server-Authority for Metrics:** PUE, DCiE, Other Facility Power, and tier badges are never computed in JS; the UI displays server-returned values only. (Only the live IT sum preview `#computed-it-preview` sums breakdown inputs locally.)
- **Responsive Design:** `styles.css` defines clean breakpoints (`@media (max-width: 1080px)`, `768px`, `640px`), collapsing the 4-column KPI grid to 2 columns and 1 column, unsticking `.topbar` on mobile, and wrapping tables in `.table-responsive` (`overflow-x: auto`).

### Weaknesses & Improvement Opportunities
1. **IEEE-754 Float Validation Divergence (`app/static/js/app.js` lines 199 & 767):** `if (total < itPower + cooling)` performs binary floating-point addition, rejecting exact decimal sums like `0.1 + 0.2 = 0.3` (`0.30000000000000004`) that the backend `Decimal` engine explicitly supports.
2. **Stricter Partial IT Breakdown Validation in UI (`app.js` lines 185–187):** In breakdown mode, `parseFiniteInput` rejects blank `servers_power`, `storage_power`, or `networking_power`, whereas the backend (`app/schemas.py` lines 46–51, 118–133) permits leaving 1 or 2 of the three blank (`None` -> `0.0`) as long as at least one is provided and sum > 0.
3. **Permanent Button Disable on Delete Failure (`app.js` lines 621–628):** `delBtn.disabled = true` has no `finally` block; if `DELETE` fails, the button stays disabled until page refresh.
4. **Duplicate Identical-Tie Summary (`app.js` lines 388–396):** When two configurations tie for best and worst `(pue, total_facility_power)`, the backend returns the same name for `best_configuration` and `worst_configuration`, producing `"Most Efficient: Config A ... vs Config A ..."` in `#comparison-summary`.
5. **Stale Comparison UI on Error (`app.js` lines 471–476):** If `compareConfigurations()` fails, the error alert displays while the previous comparison table and charts remain visible underneath.
6. **Chart Recreation Instead of In-Place Update (`charts.js` lines 32–35):** `upsertChart()` destroys and recreates `Chart` instances on every update rather than mutating `chart.data` and calling `chart.update()`, adding minor redraw overhead.
7. **State Ephemerality & No Automated Frontend Tests:** Client comparison state lives solely in memory (`state.comparisonConfigs`) and resets on reload; there are no Jest/Vitest/Playwright tests.
8. **Inline Styles in HTML (`app/templates/index.html`):** Seven inline `style="..."` attributes prevent enforcing a strict `style-src 'self'` Content Security Policy.

---

## 11. Backend Architecture Analysis

### Strengths
- **Clean Separation of Concerns:** HTTP routing (`app/api/routes.py`), schema contracts (`app/schemas.py`), pure math (`app/core/calculations.py`), business advice (`app/services/recommendations.py`), configuration (`app/config.py`), and SQLite access (`app/database/`) are cleanly isolated.
- **Factory Pattern & Lifespan Hooks (`app/main.py`):** `create_app()` allows configurable instantiation and cleanly manages SQLite initialization via `@asynccontextmanager async def lifespan`.
- **Standardized Error Envelopes (`app/main.py` lines 47–80):** Strips Pydantic's `"Value error, "` prefix for clean client error messages, returns structured `{"detail": ..., "errors": [...]}` for 422s, and catches unhandled exceptions with logging (`logger.exception`) and a generic `500` message (avoiding stack-trace leakage).
- **Dynamic Configuration for Testing:** `get_settings()` reads `os.getenv()` dynamically rather than caching globally with `@lru_cache`, allowing `monkeypatch.setenv` in `pytest` to swap `DATABASE_PATH` and `ENABLE_HISTORY_DB` seamlessly.

### Weaknesses & Improvement Opportunities
1. **Sync Blocking `sqlite3` Inside `async def` Routes (`app/api/routes.py` lines 208–289):** `get_configurations`, `save_configuration`, and `remove_configuration` are declared `async def` yet call synchronous blocking `sqlite3` functions directly on the main asyncio event loop instead of running in FastAPI's worker threadpool (`def` routes) or using `aiosqlite`.
2. **Repeated DDL Execution on Every DB Call (`app/database/db.py` line 43):** `get_connection()` invokes `init_db(db_path)` before opening the operational connection, causing every DB read/write/health-check to open/close two connections and run `CREATE TABLE IF NOT EXISTS`.
3. **Missing SQLite Error Handling in CRUD Endpoints (`app/api/routes.py` lines 214, 249, 278):** Unlike `check_db_health()` (which catches `sqlite3.Error`), CRUD routes let `sqlite3.Error` bubble to the global 500 handler instead of mapping lock/IO errors to structured `503` responses.
4. **No Logging Configuration (`app/config.py`, `app/main.py`):** `settings.log_level` is only passed to `uvicorn.run()` in `run.py`. Application-level `logging` handlers/formatters are never configured, so `logger.exception(...)` relies on Uvicorn/root logging defaults and emits no structured JSON logs or request access/latency correlation IDs.
5. **Unbounded Power Inputs & Uncaught `decimal.InvalidOperation` (`app/schemas.py`, `app/core/calculations.py`):** Extremely large finite numbers (e.g., `1e308`) pass schema validation and trigger an unhandled `decimal.InvalidOperation` in `_round_decimal()`, yielding HTTP `500`.
6. **Mixed Validation Responsibilities & Float Pre-Summation (`app/api/routes.py` line 47):** `_to_calculation_input()` sums `servers_power + storage_power + networking_power` using binary `float` to satisfy `CalculationInput.it_equipment_power: float`, even though `resolve_it_equipment_power()` later re-sums the three subsystem fields in `Decimal`.
7. **Absence of Middleware:** No `CORSMiddleware`, `TrustedHostMiddleware`, rate limiting, or HTTP security headers middleware is configured.

---

## 12. Core Business Logic Analysis

Core domain logic resides centrally in `app/core/calculations.py` and `app/services/recommendations.py`:

- **Centralization vs. Duplication:**
  - **Metric Formulas (Centralized):** PUE, DCiE, Other Facility Power, percentage shares, and efficiency tier classification exist **only** in `app/core/calculations.py`. Neither `routes.py`, `models.py`, nor `app.js` duplicates these formulas.
  - **Validation Rules (Duplicated Across 3 Layers):** `IT > 0`, `Cooling >= 0`, `Total > 0`, and `Total >= IT + Cooling` are checked independently in `app.js`, `app/schemas.py`, and `app/core/calculations.py`. While defense-in-depth between UI and API is good practice, using JS `float64` in `app.js` versus `Decimal` on the backend introduces the `0.1 + 0.2 = 0.3` divergence bug.
- **Units Supported:** Instantaneous/average **power units** `kW`, `MW`, and `W` (`ALLOWED_POWER_UNITS = ("kW", "MW", "W")`). **Energy units (`kWh`, `MWh`, `Wh`) are not implemented.**
- **Power Breakdown Handling:**
  - **IT Equipment Power:** Either direct (`it_equipment_power > 0`) or subsystem breakdown (`servers_power + storage_power + networking_power > 0`). If both are supplied, `schemas.py` and `calculations.py` require `abs(direct - sum) <= Decimal("0.0001")`.
  - **Cooling Power:** Non-negative (`>= 0`). Zero cooling triggers an informational recommendation (`"Zero Cooling Power Entered"`) rather than an error.
  - **Other Facility Power:** Computed as `Total Facility Power - IT Equipment Power - Cooling Power` using `Decimal`.
  - **Percentage Shares:** `it_share_percent`, `cooling_share_percent`, and `other_share_percent` are calculated relative to `total_facility_power` and rounded to 2 decimals. Note that independent 2-decimal rounding can occasionally yield sums of `99.99%` or `100.01%` (e.g., `33.33 + 33.33 + 33.33 = 99.99%`).
- **Recommendation Grounding (`app/services/recommendations.py`):** Evaluates strictly deterministic thresholds on `efficiency_tier`, `cooling_share_percent` (`>= 30%`, `>= 20%`, `cooling_power == 0.0`), `other_share_percent` (`>= 15%`, `>= 10%`), dominant IT subsystem (only when all three breakdown fields are non-`None`), and comparison spreads. Note: if user enters partial breakdown (e.g., `servers_power=350`, omitting `storage` and `networking`), `resolve_it_equipment_power` converts omitted subsystems to `0.0`, so `recommendations.py` still treats all three as present and reports the dominant share with `0` for omitted categories.

---

## 13. PUE Calculation Verification

### Formula Verification
Standard industry definition for instantaneous power-based PUE:
$$\text{PUE} = \frac{\text{Total Facility Power}}{\text{IT Equipment Power}}$$

Verified in `app/core/calculations.py` line 231:
```python
pue_dec = total_dec / it_dec
```
This matches the standard definition exactly. For the reference example (`IT = 500`, `Cooling = 200`, `Total = 800`), $\text{PUE} = 800 / 500 = 1.60$.

### Edge-Case & Precision Audit

| Aspect | Implementation | Verdict / Finding |
|---|---|---|
| **Zero-Value Handling** | `schemas.py` (`PositivePower`: `<= 0` rejected), `calculations.py` (`it_dec <= 0`, `total_dec <= 0`, plus explicit zero-division guard lines 228–229) | **Pass** for normal scales; **Defect** for positive IT `< 0.00005` (rounds to `0.0` in `resolve_it_equipment_power` before line 210 check!) |
| **Negative-Value Handling** | Rejected for IT (`<= 0`), cooling (`< 0`), total (`<= 0`), and `Total < IT + Cooling` | **Pass** |
| **Missing / Non-Finite Values** | `None`, `""`, `"   "`, `NaN`, `Infinity`, `-Infinity`, `bool`, and non-numeric strings rejected with `422` | **Pass** |
| **Precision & Rounding** | `pue` rounded to **4 decimals** (`_round_decimal(pue_dec, 4)`); UI and `pue_explanation` format `{pue:.2f}` | **Partial Defect** (2 issues below) |
| **Unit Consistency** | All inputs in a request share one unit (`kW`, `MW`, or `W`); PUE is dimensionless | **Pass** (Note: cross-unit comparison e.g. `kW` vs `MW` is rejected rather than normalized) |

**Confirmed PUE Bugs / Discrepancies Observed in Live In-Memory Checks:**
1. **Near-Ideal Tier Misclassification (`app/core/calculations.py` lines 238, 245):**
   - Input: `it_equipment_power=1000, cooling_power=0.04, total_facility_power=1000.04`.
   - Observed result: `pue = 1.0`, `dcie = 100.0`, `efficiency_tier = "ideal"` (`"Theoretical Ideal"`), even though `total > it` and `cooling_power = 0.04`. Rounding `pue_dec` (`1.00004`) to 4 decimal places before `classify_efficiency(pue)` causes `pue == 1.0` to trigger erroneously.
   - Similarly, for `1004 / 1000` (`pue = 1.004`), `classify_efficiency` returns `"Very Efficient"` while `pue_explanation` displays `{pue:.2f}` -> `"A PUE of 1.00 means ... (0.00 kW per kW of IT load ...). Status: Very Efficient"`, contradicting itself.
2. **Premature 4-Decimal Rounding in `resolve_it_equipment_power()` (`app/core/calculations.py` lines 155, 185–188):**
   - Input: `servers_power=0.00004, storage_power=0, networking_power=0, cooling_power=0.00002, total_facility_power=0.00008, unit="MW"` (`40 W` IT).
   - Observed result: `PowerCalculationRequest` passes (`schema OK`), then `calculate_power_metrics` raises `ValueError: IT equipment power must be greater than zero.` because `0.00004` rounds to `0.0` at 4 decimals!
   - Input: `it_equipment_power=0.00006, cooling_power=0.00001, total_facility_power=0.00008, unit="MW"`.
   - Observed result: `PowerCalculationRequest` passes, then `calculate_power_metrics` raises `ValueError: Total facility power (0.0001 MW) cannot be less than IT equipment power plus cooling power (0.0001 MW).` because `it_equipment_power` rounded up to `0.0001` while `total_facility_power` stayed unrounded at `0.00008`.
3. **Unhandled `decimal.InvalidOperation` on Extreme Values (`app/core/calculations.py` line 96):**
   - Input: `it_equipment_power=1, cooling_power=0, total_facility_power=1e308`.
   - Observed result: `POST /api/calculate` returns **HTTP `500`** because `Decimal('1e+308').quantize(Decimal('0.0001'))` exceeds Python's default 28-digit Decimal precision.

---

## 14. DCiE Calculation Verification

### Formula Verification
Standard industry definition for instantaneous power-based DCiE:
$$\text{DCiE (\%)} = \left(\frac{\text{IT Equipment Power}}{\text{Total Facility Power}}\right) \times 100 = \frac{1}{\text{PUE}} \times 100$$

Verified in `app/core/calculations.py` line 232:
```python
dcie_dec = (it_dec / total_dec) * Decimal("100")
```
Computing `dcie_dec` directly from `(it_dec / total_dec) * 100` rather than dividing `100` by the rounded `pue` avoids cascading rounding errors!

### Mathematical Consistency Check
- **Reference Case (`500 / 800`):** $\text{PUE} = 1.60$, $\text{DCiE} = (500 / 800) \times 100 = 62.5\%$, and $100 / 1.60 = 62.5\%$. Exact match.
- **Theoretical Ideal (`400 / 400`):** $\text{PUE} = 1.00$, $\text{DCiE} = 100.0\%$, and $100 / 1.00 = 100.0\%$. Exact match.
- **Preset A (`500 / 900`):** Backend returns `pue = 1.8`, `dcie = 55.56` (rounded to 2 decimals); UI displays `1.80` and `55.6%` (`toFixed(1)`). Mathematically $100 / 1.8 = 55.5555...\%$.
- **Precision Note:** Because `pue` is rounded to 4 decimal places while `dcie` is rounded to 2 decimal places (and rendered to 1 decimal place in UI/explanation strings), minor display-level discrepancies up to `0.05%` can occur between `100 / displayed_pue` and `displayed_dcie`, which is normal rounding behavior—except for extreme ratios (e.g., `total = 1e308, it = 1`) where `dcie` rounds to `0.0%` while `pue` is `1e308`.

---

## 15. Configuration Comparison Analysis

Evaluated across `app/core/calculations.py:compare_configurations()`, `app/schemas.py:CompareConfigurationsRequest`, `app/services/recommendations.py:generate_comparison_recommendations()`, and `app/static/js/app.js`:

- **Creation & Storage:**
  - Frontend initializes `state.comparisonConfigs` in browser memory with 3 presets (`Configuration A: Traditional Data Centre` PUE 1.80, `Configuration B: Improved Cooling System` PUE 1.50, `Configuration C: Optimized Infrastructure` PUE 1.25).
  - Users can add configurations from the Calculator (`Add to Comparison`), from the inline Comparison form, or from SQLite History (`Compare`). Duplicate names in the UI are auto-suffixed (`Name (2)`), whereas direct API calls with case-insensitive duplicate names are rejected (`422`) by `CompareConfigurationsRequest`.
  - Comparisons themselves are **stateless** (computed on demand via `POST /api/compare`; SQLite persists individual configurations only, not comparison sets).
- **Consistency & Ranking:**
  - Minimum 2 and maximum 20 configurations enforced by `CompareConfigurationsRequest` (`min_length=2, max_length=20`).
  - All configurations in a comparison must share the exact same unit (`kW`, `MW`, or `W`).
  - Each configuration is evaluated through the exact same `calculate_power_metrics()` function—metrics are 100% consistent with single-configuration calculations.
  - `best` and `worst` are selected by tuple `(r.pue, r.total_facility_power)`.
  - Power savings (`facility_power_difference`) are computed **only when `equal_it_load` is `True`** (`len({r.it_equipment_power for r in results}) == 1`), preventing misleading raw kW comparisons across differently sized facilities.
- **Comparison Edge Cases Identified:**
  1. **Tied Best/Worst Selection (`calculations.py` lines 305–306):** If two configurations have identical `(pue, total_facility_power)`, Python's `min()` and `max()` both return the first element, making `best_configuration == worst_configuration`.
  2. **Direct Python Call Missing Duplicate Name Check (`calculations.py` lines 289–333):** `compare_configurations()` does not enforce unique `configuration_name` values if called directly outside `CompareConfigurationsRequest`.
  3. **Equal IT Load Precision (`calculations.py` line 311):** `it_loads` checks exact equality on rounded `it_equipment_power`; no tolerance exists, and cross-unit comparison (e.g., `500 kW` vs `0.5 MW`) is disallowed.

---

## 16. API Analysis

Inspecting all 7 routes registered on `router` in `app/api/routes.py`:

### Endpoint Inventory

| Method | Endpoint | Purpose | Request Schema / Params | Response Schema & Status | Validation | Error Handling | Dependencies |
|---|---|---|---|---|---|---|---|
| `GET` | `/` | Serve responsive web dashboard | `Request` (none) | `HTMLResponse` (`200 OK`) | None | Global HTTP/500 handlers | `Jinja2Templates`, `get_settings` |
| `GET` | `/health` | Report API & optional SQLite readiness | None | `HealthResponse` (`200 OK`, `status: healthy\|degraded`) | None | `check_db_health` catches `sqlite3.Error` | `get_settings`, `check_db_health` |
| `POST` | `/api/calculate` | Compute PUE, DCiE, shares, and recommendations | `PowerCalculationRequest` (JSON) | `PowerCalculationResponse` (`200 OK`) | Pydantic v2 (`extra="forbid"`, finite nums, IT sum, `Total >= IT+Cooling`) | `422` via `RequestValidationError` or `ValueError` | `_to_calculation_input`, `calculate_power_metrics`, `generate_recommendations` |
| `POST` | `/api/compare` | Compare 2–20 named configurations & return chart arrays | `CompareConfigurationsRequest` (JSON) | `CompareConfigurationsResponse` (`200 OK`) | Pydantic v2 (`2..20` configs, uniform unit, unique case-insensitive names) | `422` via `RequestValidationError` or `ValueError` | `compare_configurations`, `generate_comparison_recommendations` |
| `GET` | `/api/configurations` | List saved configurations newest-first | None (no pagination) | `ConfigurationListResponse` (`200 OK`) | None | Returns `enabled: false, count: 0` if DB off; **no `sqlite3.Error` catch** | `get_settings`, `db_models.list_configurations` |
| `POST` | `/api/configurations` | Validate, compute server-side, and save to SQLite | `NamedConfigurationInput` (JSON) | `SavedConfigurationItem` (`201 Created`) | Pydantic v2 (`PowerCalculationRequest` + non-empty `configuration_name`) | `503` if DB off; `422` on invalid input; **no `sqlite3.Error` catch** | `get_settings`, `calculate_power_metrics`, `db_models.create_configuration` |
| `DELETE` | `/api/configurations/{config_id}` | Delete saved configuration by ID | Path `config_id: int` | `DeleteConfigurationResponse` (`200 OK`) | Path `int` + `if config_id <= 0` -> `422` | `422` invalid ID, `503` DB off, `404` not found; **no `sqlite3.Error` catch** | `get_settings`, `db_models.delete_configuration` |

### API Governance & Cross-Cutting Review
- **Status Codes & Consistency:** Consistent JSON structure (`{"detail": ...}` for errors, `{"detail": ..., "errors": [...]}` for 422 validation errors). Note that `app/main.py` and `routes.py` use `status.HTTP_422_UNPROCESSABLE_CONTENT` (valid in installed FastAPI `0.165.0` / Starlette `1.10.0`, though incompatible with older FastAPI releases near the `>=0.115.0` lower bound in `requirements.txt` — *see Section 25*).
- **CORS:** Not configured (`CORSMiddleware` absent). Same-origin requests from `GET /` succeed; cross-origin browser consumers are blocked by default.
- **Authentication / Authorization / Rate Limiting:** **Not implemented.** Any reachable client can invoke calculations or mutate/delete SQLite history without credentials or throttling.
- **Pagination:** `GET /api/configurations` executes `SELECT * FROM configurations ORDER BY id DESC` with no `LIMIT`/`OFFSET`. Unbounded growth would slow responses over time.
- **OpenAPI / Swagger Documentation:** Automatically generated by FastAPI at `/docs`, `/redoc`, and `/openapi.json`, and linked directly from the dashboard header.

---

## 17. Database and Data Management Analysis

### Current Storage Architecture
- **Technology:** Python standard-library `sqlite3` (optional persistence controlled by `ENABLE_HISTORY_DB`, defaulting to `true` in `.env.example` and `app/config.py`).
- **Location:** Configurable via `DATABASE_PATH` (defaults to `data/configurations.db`, resolved relative to `BASE_DIR`). Currently `data/configurations.db` exists on disk (`12,288` bytes) with **0 rows** (`configurations` table + `sqlite_sequence`).
- **Schema (`app/database/db.py` lines 8–29):**
  Single table `configurations` with 18 columns: `id` (`INTEGER PRIMARY KEY AUTOINCREMENT`), `configuration_name` (`TEXT NOT NULL`), `unit` (`TEXT NOT NULL DEFAULT 'kW'`), `servers_power`, `storage_power`, `networking_power` (nullable `REAL`), `it_equipment_power`, `cooling_power`, `total_facility_power`, `other_facility_power`, `pue`, `dcie`, `it_share_percent`, `cooling_share_percent`, `other_share_percent` (`REAL NOT NULL`), `efficiency_tier`, `efficiency_status`, `created_at` (`TEXT NOT NULL`).

### Technical Findings
1. **No Foreign Keys, Indexes, or Migrations:** Single flat table (`configurations`). No migration tool (e.g., Alembic) or `PRAGMA user_version` tracking exists; adding columns later requires manual `ALTER TABLE` or DB recreation.
2. **Repeated `init_db()` Calls:** `get_connection()` calls `init_db(db_path)` on every query, opening a separate connection just to run `CREATE TABLE IF NOT EXISTS`.
3. **No SQLite Pragmas Configured:** Neither `PRAGMA journal_mode=WAL` nor `PRAGMA busy_timeout` is enabled (beyond Python's 5-second default timeout), and SQLite `REAL` stores IEEE-754 64-bit floats rather than exact decimal text/scaled integers (meaning stored values reflect the rounded Python `float` outputs).
4. **No Backup or Concurrency Suitability:** SQLite resides on the local filesystem (ephemeral if container/instance disk is lost without EBS snapshots or S3 backups) and requires `--workers 1` in `deploy/data-centre-analyzer.service` to reduce SQLite write-lock contention.
5. **Persistence Necessity:** Optional for pure stateless calculator/comparison use (`ENABLE_HISTORY_DB=false` works cleanly), **necessary** for configuration history (`Saved Configuration History`), and inadequate for multi-instance / horizontally scaled cloud deployments (where Amazon RDS PostgreSQL would be required).

---

## 18. Code Quality and Maintainability Assessment

### Code Quality Strengths
- Clean PEP 8 formatting, consistent type annotations (`from typing import ...`, Python 3.10+ union syntax `str | None`), concise docstrings across modules, and clear naming.
- Domain-first design: `app/core/calculations.py` and `app/services/recommendations.py` have zero framework dependencies (pure Python + stdlib).
- Safe SQL parameterization (`?`) and safe DOM rendering (`textContent`, `createElement`) throughout.

### Specific Findings by Classification

| Category | Exact Location | Details |
|---|---|---|
| **Well Implemented** | `app/core/calculations.py:calculate_power_metrics` | Clean `Decimal` pipeline, explicit zero-division guard, clear immutable `@dataclass(frozen=True)` return contracts. |
| **Well Implemented** | `app/schemas.py:_coerce_finite_float` | Thorough rejection of `bool`, empty strings, whitespace, `NaN`, and `±Infinity` before float coercion. |
| **Needs Improvement** | `app/core/calculations.py:_round_decimal` (L93–97) & `resolve_it_equipment_power` (L155, L185) | `quantize` fails on `1e308` (`InvalidOperation`), premature 4-decimal rounding breaks small MW inputs, and pre-rounding `pue` breaks `classify_efficiency(1.00004)`. |
| **Needs Improvement** | `app/static/js/app.js` (L199, L767) | Raw JS float comparison `total < itPower + cooling` breaks valid decimal sums (`0.1 + 0.2 < 0.3` drift). |
| **Needs Improvement** | `app/api/routes.py` (L43–62, L208–289) | Float pre-addition in `_to_calculation_input()`, blocking `sqlite3` inside `async def` handlers, and no `sqlite3.Error` catch. |
| **Needs Improvement** | `app/database/db.py` (L40–50) | `get_connection()` invokes `init_db()` on every single query. |
| **Duplicated Logic** | `app/core/calculations.py` vs `app/schemas.py` vs `app/static/js/app.js` | Cross-field power constraints (`IT > 0`, `Total >= IT + Cooling`, IT sum) are implemented three times across frontend, schema, and domain layer. |
| **Duplicated Logic** | `app/core/calculations.py` (L305–306) & `app/services/recommendations.py` (L176–177) | `min(results, key=lambda r: (r.pue, r.total_facility_power))` and `max(...)` are recomputed in `recommendations.py` even though `ComparisonResult` already computed `best_configuration` and `worst_configuration`. |
| **Dead / Unused Code** | `app/database/models.py:get_configuration_by_id` (L108–115) | Never called anywhere in `app/` or `tests/`. |
| **Hardcoded Values** | `app/static/js/app.js` (L15–37), `app/templates/index.html` (L58–106), `deploy/data-centre-analyzer.service` (L7–11) | Sample presets, default baseline HTML metrics, and `/home/ubuntu/...` paths + `User=ubuntu` are hardcoded. |

---

## 19. Security Audit

### Secret & Repository Hygiene Scan
- **Tracked Files & `.gitignore`:** `.env` does **not** exist in the workspace, and `.gitignore` properly excludes `.env`, `.env.local`, `.env.*.local`, `*.db`, `data/`, `.venv/`, and `__pycache__/`.
- **Git History Scan:** Running `git grep` across commit `1106dd2` (and inspecting deleted `docs/viva_guide.md` in `1106dd2`) confirmed **zero API keys, passwords, tokens, AWS keys, or private keys** in the repository or commit history.

### Categorized Security Findings

| Severity | Finding | Evidence & Risk Analysis | Remediation |
|---|---|---|---|
| **High** | **No Authentication or Authorization on Persistence & Compute Endpoints** | `app/api/routes.py` exposes `GET/POST/DELETE /api/configurations` and `POST /api/calculate` / `POST /api/compare` publicly. When exposed on EC2 (`0.0.0.0:8000` or `:80`), any anonymous user can read, create, or delete SQLite records. (*Confirmed design gap; acceptable only for isolated single-user academic demos.*) | Add API key, HTTP Basic/Bearer auth, or Cognito/reverse-proxy auth before any shared/internet-facing use. |
| **High** | **Unencrypted HTTP Transport in Deployment Configs** | `deploy/data-centre-analyzer.service` serves plaintext HTTP on `:8000` and `deploy/nginx-data-centre-analyzer.conf` listens only on `listen 80;` without TLS/HTTPS redirect or ACM/Let's Encrypt certificates. (*Confirmed config state.*) | Terminate TLS at an ALB (with ACM) or Nginx with Let's Encrypt HTTPS and HTTP->HTTPS redirect. |
| **Medium** | **No Rate Limiting or Upper Numeric Bounds (`DoS` / HTTP 500 Trigger)** | `POST /api/calculate` crashes with HTTP `500` on `total_facility_power=1e308` (confirmed via `TestClient`), and neither FastAPI nor `nginx-data-centre-analyzer.conf` enforces request rate limiting (`limit_req_zone`) or upper power bounds. | Guard `_round_decimal` against `InvalidOperation`, cap realistic numeric bounds (e.g., `<= 1e9`), and add Nginx/SlowAPI rate limiting. |
| **Medium** | **Missing HTTP Security Headers & Strict CSP** | Neither `app/main.py` nor `deploy/nginx-data-centre-analyzer.conf` emits `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, or `Content-Security-Policy`. `index.html` also uses 7 inline `style="..."` attributes, blocking strict `style-src 'self'`. | Add security headers in Nginx/FastAPI middleware and move inline styles into `styles.css`. |
| **Low** | **Public Swagger/OpenAPI Endpoints Always Enabled in Production** | `app/main.py:create_app()` does not disable `docs_url`, `redoc_url`, or `openapi_url` when `APP_ENV=production` (intentional for academic viva per `deployment.md`, but exposes full schema externally). | Optionally disable `/docs` and `/openapi.json` when `app_env == "production"` unless explicitly enabled. |
| **Low** | **No CORS Policy or `TrustedHostMiddleware`** | `app/main.py` configures neither `CORSMiddleware` nor `TrustedHostMiddleware`. Defaulting to no CORS blocks cross-origin browsers (safe), while missing `TrustedHostMiddleware` allows arbitrary `Host` headers if exposed directly without Nginx. | Configure `TrustedHostMiddleware` and explicit `allow_origins` if cross-origin access is ever needed. |
| **Informational** | **XSS & SQL Injection Protections Verified Strong** | `app/static/js/app.js` uses `textContent`/`createElement` exclusively (no `innerHTML`), and `app/database/models.py` uses parameterized `?` SQLite queries exclusively. | Maintain these patterns in all future edits. |

---

## 20. Testing and Quality Assurance Assessment

### Observed Test Execution
Executed non-destructively via `.venv/bin/pytest -v` (using isolated `tmp_path` SQLite DBs in `tests/test_api.py`):

- **Result:** **`31 passed, 1 warning in 0.63s`** (Python `3.14.4`, `pytest 9.2.0`).
- **Warning Observed:** `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.` (`fastapi/testclient.py:1`).
- **Coverage Tooling:** `pytest-cov` / `coverage` is not installed in `.venv` (not declared in `requirements.txt`), so line/branch coverage percentage could not be measured.

### Test Inventory & Gap Analysis

| Test File | Tests | What Is Covered | Missing Coverage & Unhandled Edge Cases |
|---|---|---|---|
| `tests/test_calculations.py` | 8 tests | Reference example (`500/200/800`), IT breakdown summation, ideal `PUE=1.0` & 0 cooling, `0.1+0.2=0.3` Decimal precision, threshold boundaries, equal-IT and unequal-IT comparisons, recommendation categories | No tests for sub-`0.0001` MW inputs (`0.00004`), near-ideal rounding (`1000.04 / 1000`), extreme values (`1e308`), tied `(pue, total)` comparison rankings, or partial breakdown (`servers` only with `storage=None`) |
| `tests/test_validation.py` | 16 tests (incl. 9 parametrized) | Zero/negative IT, zero combined IT breakdown, negative cooling, zero total, `Total < IT + Cooling`, mismatched IT sum, `nan`/`inf`/`-inf`/booleans/empty strings/`"abc"`/`None`, forbidden manual `pue`/`dcie`, invalid comparison counts/units/duplicate names | No tests for whitespace-only `configuration_name` on `NamedConfigurationInput`, `> 20` comparison items, >100-char names, unsupported `unit` values (e.g., `"BTU"`), or direct `compare_configurations()` with duplicate names |
| `tests/test_api.py` | 7 tests | `/`, `/docs`, `/openapi.json`, all 5 `/static/*` routes, `/health`, `POST /api/calculate` valid & invalid, `POST /api/compare`, `/api/configurations` CRUD + 404/422, `ENABLE_HISTORY_DB=false` (`503`) | No tests for `POST /api/configurations` validation errors, `/health` degraded state when DB path is unwritable (`database_ok: false`), `DELETE /api/configurations/-1`, or HTTP 500 on `1e308` |
| **Frontend / E2E / CI** | **0 tests** | Not implemented | No JS unit tests (e.g., Vitest), no browser E2E tests (e.g., Playwright) for DOM interactions or Chart.js rendering, and no CI workflow running `pytest`. |

---

## 21. Docker and Containerization Assessment

- **Current Status:** **Docker is NOT implemented.** Inspection of the repository confirmed the absence of `Dockerfile`, `docker-compose.yml`, `.dockerignore`, and container build/startup scripts. Also verified `docker` / `docker-compose` are not installed on the local environment (`which docker docker-compose` returned empty).
- **Suitability Evaluation:** Containerizing this application would significantly improve environment reproducibility between Ubuntu development (`Python 3.14.4`) and AWS deployment (`Ubuntu 22.04/24.04 LTS`), eliminate host Python version drift (`3.10`–`3.14`), and unlock AWS container services (ECS Fargate, App Runner, or Docker on EC2).
- **Design Considerations if Containerized:**
  - Use a multi-stage or slim Python image (`python:3.12-slim` or `python:3.14-slim`) running as a non-root user.
  - Exclude `.venv/`, `data/`, `.git/`, `.pytest_cache/`, and `tests/` via `.dockerignore`.
  - Keep `--workers 1` if mounting SQLite on a persistent Docker volume (`/app/data`), or migrate to Amazon RDS PostgreSQL before scaling horizontally across containers.
  - Include a `HEALTHCHECK` calling `/health` and load configuration strictly via runtime environment variables rather than baking `.env` into the image.

---

## 22. AWS Cloud Deployment Readiness

### Current Deployment Artifacts
The repository includes two EC2-oriented deployment templates plus `docs/deployment.md`:
- `deploy/data-centre-analyzer.service`: `systemd` unit bound to `/home/ubuntu/data-centre-efficiency-analyzer`, reading `.env`, running Uvicorn on `0.0.0.0:8000` with `--workers 1`.
- `deploy/nginx-data-centre-analyzer.conf`: Port-80 reverse proxy forwarding to `127.0.0.1:8000`.
- **Important Deployment Caveat:** `EnvironmentFile=/home/ubuntu/data-centre-efficiency-analyzer/.env` in `deploy/data-centre-analyzer.service` has no `-` prefix; `systemd` will fail to start the service unless `.env` is manually created first. Additionally, `Nginx` does not configure HTTPS or `client_max_body_size` / rate limits.

### 10-Point AWS Readiness Checklist

| # | Readiness Criterion | Current Status | Evidence & Assessment |
|---|---|---|---|
| 1 | **Deployment-Ready Now?** | **Partially (Demo Only)** | Suitable for a single-EC2 academic demo behind Security Groups; **not** hardened for public production (no auth, no HTTPS, uncaught `1e308` 500, no rate limiting). |
| 2 | **Docker Suitable for AWS?** | **Not Applicable (Missing)** | No Dockerfile exists; currently targets bare-metal/VM `venv` + `systemd` on EC2. |
| 3 | **Environment Variable Management** | **Good** | All runtime settings (`HOST`, `PORT`, `APP_ENV`, `LOG_LEVEL`, `ENABLE_HISTORY_DB`, `DATABASE_PATH`) come from env vars via `.env.example` / `app/config.py`; zero hardcoded secrets. |
| 4 | **Configurable Application Ports** | **Partially** | `run.py` honors `HOST` and `PORT`; however, `deploy/data-centre-analyzer.service` hardcodes `--host 0.0.0.0 --port 8000` in `ExecStart` instead of `${HOST}`/`${PORT}`. |
| 5 | **Health Checks Available** | **Yes** | `GET /health` returns JSON with `status` (`healthy`/`degraded`), `database`, and `database_ok`, suitable for ALB Target Group or EC2 monitoring probes. (Note: always returns HTTP `200` even when `status == "degraded"`, so an ALB checking only HTTP 200 wouldn't detect DB failure unless inspecting response or returning `503`.) |
| 6 | **Cloud-Suitable Logging** | **Partially** | `systemd` forwards `stdout`/`stderr` to `journald`, which can forward to CloudWatch Agent; however, logs are plain unstructured text without request IDs or app-level log configuration. |
| 7 | **Persistent Storage Required?** | **Optional / Conditional** | Required only when `ENABLE_HISTORY_DB=true`. Local SQLite on EBS works for 1 EC2 node (`--workers 1`), but lacks automated backups unless EBS snapshots or S3 export are added; horizontal scaling requires RDS. |
| 8 | **Failure Recovery** | **Basic (Single Node)** | `systemd` provides `Restart=always` (`RestartSec=5`), recovering from process crashes. No Auto Scaling, Multi-AZ failover, or automated DB recovery exists. |
| 9 | **AWS IAM Least Privilege** | **Not Yet Defined** | App uses zero AWS SDKs (`boto3` not installed), so no IAM credentials are needed today. When adding CloudWatch Agent / SSM / S3 backups, an EC2 Instance Profile with minimal scoped IAM policies should replace static keys. |
| 10 | **Monitoring & Observability** | **Minimal** | Only `/health` exists. No Prometheus `/metrics`, CloudWatch custom metrics, latency histograms, or alarm definitions exist. |

### Evaluation Against Candidate AWS Services

| AWS Service | Existing Implementation | Recommended Role in AWS Architecture |
|---|---|---|
| **Amazon EC2** | Target host documented in `docs/deployment.md` & `deploy/*.service` | Run app (`t3.micro`/`t2.micro` Ubuntu LTS) for low-cost single-node deployment. |
| **Amazon VPC** | Not defined in repo (no IaC) | Isolate EC2/ALB/RDS inside public (ALB) and private (App/RDS) subnets. |
| **Security Groups** | Documented manually in `docs/deployment.md` (ports 22, 8000, 80) | Restrict SSH (`22`) to admin IP or replace SSH with SSM; restrict app port (`8000`) to ALB/Nginx only. |
| **AWS IAM** | Not used (`boto3` absent) | Attach least-privilege Instance Profile for CloudWatch Logs, SSM Session Manager, and S3 backups. |
| **Amazon EBS** | Root volume documented in `docs/deployment.md` | Persist OS and SQLite DB (`data/configurations.db`) with scheduled EBS snapshots if keeping SQLite. |
| **Amazon S3** | Not implemented | Store static backups/SQLite exports or offload static assets/audit reports. |
| **Amazon CloudWatch** | Not implemented | Aggregate Uvicorn/Nginx logs via CloudWatch Agent and alert on `/health`, 5xx rate, CPU, and disk. |
| **AWS Systems Manager** | Not implemented | Parameter Store for env config + SSM Session Manager to eliminate public port-22 SSH exposure. |
| **AWS Certificate Manager** | Not implemented | Provision free TLS certificates attached to an Application Load Balancer (ALB) for HTTPS (`443`). |

---

## 23. Performance Assessment

- **Startup Time:** Extremely fast (<1 second in testing; `31` tests including multiple `TestClient` app lifecycles complete in `0.63s`). Minimal dependencies keep memory footprint low (well suited for `1 GB` RAM `t3.micro`/`t2.micro`).
- **Frontend Asset Size & Caching:** Total repository assets are compact (`chart.umd.min.js` is `205,889` bytes / ~201 KiB; CSS is 823 lines; JS modules total 1,085 lines). However, neither FastAPI `StaticFiles` nor `deploy/nginx-data-centre-analyzer.conf` sets `Cache-Control` headers or gzip/Brotli compression in Nginx for `/static/assets/chart.umd.min.js`.
- **Calculation Efficiency:** `O(1)` per single calculation and `O(N)` (`N <= 20`) per comparison using lightweight `Decimal` math; negligible CPU cost.
- **Unnecessary / Redundant Operations:**
  - Initial `init()` triggers 4 parallel requests (`Promise.all`), which is clean and avoids waterfall latency.
  - Clicking **Add to Comparison** (`app.js` line 717) performs **two** sequential API round-trips (`POST /api/calculate` to validate, followed by `POST /api/compare` across the whole array).
  - `get_connection()` in `app/database/db.py` performs an extra SQLite connection open/close + `CREATE TABLE IF NOT EXISTS` on every DB call.
  - `GET /api/configurations` fetches all rows unconditionally without pagination.
  - Synchronous `sqlite3` calls execute inside `async def` route handlers, briefly blocking the event loop on disk I/O under concurrent requests.

---

## 24. UI/UX and Accessibility Assessment

### UI/UX Strengths
- **Clear Visual Hierarchy:** Top sticky navigation, summary hero, 4-card KPI dashboard with color-coded tier badges, DCiE progress bar, calculator/explanation side-by-side split, 2x2 Chart.js grid, comparison table with `"Best"` row highlighting, and saved history table.
- **Helpful Presets & Immediate Feedback:** Pre-loaded reference example (`500 / 200 / 800 kW` -> `PUE 1.60`, `DCiE 62.5%`) and 3 sample configurations (`A / B / C`) allow instant comprehension without manual data entry.
- **Live Feedback:** Live IT equipment power preview (`#computed-it-preview`), inline validation banners (`role="alert"`), and loading state on the calculate button (`"Calculating…"`).

### Accessibility & UX Gaps
- **Missing Skip Link & Landmarks Polish:** No `<a class="skip-link" href="#dashboard">Skip to main content</a>` for keyboard users navigating past the topbar.
- **Canvas Accessibility (`index.html` lines 344, 352, 360, 368):** The 4 `<canvas>` elements have no `role="img"` or descriptive `aria-label` (nor `<noscript>`/table fallback) for screen reader users.
- **Table Semantics (`index.html` lines 424–486):** Comparison and History `<table>` elements omit `<caption>` and `scope="col"` on `<th>` headers.
- **Reduced Motion & Focus Contrast:** `scrollIntoView({ behavior: "smooth" })` (`app.js` lines 511, 609) ignores `prefers-reduced-motion: reduce`; `input:focus, select:focus { outline: none; box-shadow: ... }` (`styles.css` lines 408–413) hides focus indicators in Windows High Contrast / `forced-colors` mode.
- **Missing Loading Indicators on Comparison & Delete/Save Actions:** While `#btn-calculate` and `#btn-save-history` disable during requests, `#comparison-add-form` submit and `#btn-reset-presets` lack loading states, and deleting a saved configuration occurs immediately without confirmation or undo.
- **Mobile Usability:** Good responsive stacking (`@media (max-width: 640px)`), though multi-column tables require horizontal scrolling (`overflow-x: auto`).

---

## 25. Dependencies and Configuration Audit

### Python Dependencies (`requirements.txt`)

| Package | Constraint | Installed | Used In | Essential? | Assessment & Compatibility Notes |
|---|---|---|---|---|---|
| `fastapi` | `>=0.115.0` | `0.165.0` | `app/main.py`, `app/api/routes.py` | **Yes** | Core API framework. **Compatibility risk:** `app/main.py` and `routes.py` use `status.HTTP_422_UNPROCESSABLE_CONTENT`, which was added in newer Starlette/FastAPI releases after `0.115.0` (unverified externally on `0.115.0` exact install; older versions used `HTTP_422_UNPROCESSABLE_ENTITY`). |
| `uvicorn[standard]` | `>=0.32.0` | `0.54.0` | `run.py`, `deploy/*.service` | **Yes** | ASGI server. Note `[standard]` installs `websockets` and `watchfiles` which are unused in production (only `reload` in dev uses `watchfiles`). |
| `pydantic` | `>=2.10.0` | `2.14.4` | `app/schemas.py` | **Yes** | Core request/response schema validation. |
| `python-dotenv` | `>=1.0.1` | `1.2.4` | `app/config.py` | **Yes** | Loads `.env` locally; redundant if all env vars are injected by `systemd`/`Docker`, though lightweight and harmless. |
| `jinja2` | `>=3.1.4` | `3.1.6` | `app/api/routes.py` | **Yes** | Required by FastAPI `Jinja2Templates` to render `index.html`. |
| `pytest` | `>=8.3.0` | `9.2.0` | `tests/*.py` | **Dev/Test Only** | Mixed into runtime `requirements.txt`; should move to `requirements-dev.txt` or `pyproject.toml`. |
| `httpx` | `>=0.27.0` | `0.28.1` | `tests/test_api.py` (`TestClient`) | **Dev/Test Only** | Mixed into runtime `requirements.txt`. Installed `0.28.1` triggers `StarletteDeprecationWarning` on Starlette `1.10.0` (`install httpx2 instead`). |

- **Dependency Pinning Gap:** All 7 entries use unbounded `>=` lower bounds without upper version caps or a lockfile (`requirements.lock` / `uv.lock` / `pip freeze`), making future fresh installs on EC2 non-deterministic.

### Frontend & Environment Configuration Audit
- **Chart.js (`app/static/assets/chart.umd.min.js`):** Chart.js `v4.4.6` (with `@kurkle/color v0.3.2`). Used by `app/static/js/charts.js`; essential for visualizations and smartly vendored locally.
- **`.env.example` vs `app/config.py`:** All 7 keys (`APP_NAME`, `APP_ENV`, `LOG_LEVEL`, `HOST`, `PORT`, `ENABLE_HISTORY_DB`, `DATABASE_PATH`) match `app/config.py:get_settings()` 1:1.
- **Configuration Weaknesses:** `_parse_int()` silently falls back to `8000` on invalid `PORT` without raising or logging, and does not validate port range (`1..65535`). `app.main.py` evaluates `settings.app_name` at module import time inside `create_app()`, whereas `routes.py` evaluates `get_settings()` per request.

---

## 26. GitHub and Documentation Assessment

### Git Repository Audit
- **Branch & Commit History:** Single branch `main` tracking `origin/main` with **1 monolithic initial commit** (`1106dd2`, 33 files, 5,310 insertions). No feature branches, tags, PR templates, `LICENSE`, `CONTRIBUTING.md`, or `.github/` workflows exist.
- **`.gitignore`:** Well-crafted (excludes `.venv/`, `.env*`, `*.db*`, `data/`, `logs/`, caches, IDE directories).
- **Working Tree Anomaly:** `git status` shows **`D docs/viva_guide.md`** (90 lines deleted locally, uncommitted).

### Documentation Completeness & Accuracy

| Document | Quality & Coverage | Discrepancies / Missing Elements |
|---|---|---|
| `README.md` (244 lines) | Clear problem statement, objectives, stack, formulas, reference example, local setup, testing (`pytest -v`), API table, and AWS summary. | Line 244 links to `docs/viva_guide.md`, which is deleted in the working tree (broken link); does not warn about `0.1+0.2` JS precision bug or `systemd` `.env` requirement. |
| `docs/architecture.md` (139 lines) | Explains layers, Mermaid data flow, thresholds, and schema. | **Outdated:** Section 2 tree omits `api.js`, `charts.js`, `chart.umd.min.js`, and `deploy/`; Section 5 SQL schema lists `name TEXT NOT NULL` and 14 columns instead of `app/database/db.py`'s `configuration_name TEXT NOT NULL` and 18 columns (`it_share_percent`, `cooling_share_percent`, `other_share_percent`, `efficiency_tier`). |
| `docs/deployment.md` (164 lines) | Practical AWS EC2 Ubuntu walkthrough covering Free Tier costs, Security Groups, `venv`, `.env`, `systemd`, optional Nginx, verification, and shutdown cleanup. | Lacks HTTPS/TLS setup instructions, automated DB backup steps, and warning that `EnvironmentFile=` in `deploy/data-centre-analyzer.service` fails startup if `.env` was not created. |
| **Onboarding Readiness** | **High for local Ubuntu dev & basic EC2** | A new developer can clone, create `.venv`, `pip install -r requirements.txt`, `python run.py`, and run `pytest -v` using `README.md` alone. Missing `LICENSE`, `CHANGELOG.md`, and CI/Docker instructions. |

---

## 27. Identified Bugs and Technical Debt

| ID | Type | Location | Observed Behavior & Technical Impact |
|---|---|---|---|
| **BUG-01** | **Confirmed Bug (Crash / HTTP 500)** | `app/core/calculations.py:_round_decimal` (L96) | `value.quantize(quant, rounding=ROUND_HALF_UP)` raises unhandled `decimal.InvalidOperation` on extreme finite inputs like `total_facility_power=1e308, it_equipment_power=1`, causing `POST /api/calculate` to return HTTP `500`. |
| **BUG-02** | **Confirmed Bug (Client Validation)** | `app/static/js/app.js` (L199, L767) | Uses binary JS `Number` (`itPower + cooling`) to check `total < itPower + cooling`, rejecting valid decimal inputs such as `0.1 MW` IT + `0.2 MW` cooling + `0.3 MW` total (`0.30000000000000004 > 0.3`). |
| **BUG-03** | **Confirmed Bug (Rounding Distortion)** | `app/core/calculations.py:resolve_it_equipment_power` (L155, L185–188) | Rounds resolved IT power to 4 decimal places before calculation. Valid `0.00004 MW` becomes `0.0` (`ValueError: IT equipment power must be greater than zero`), and `0.00006 MW` rounds up to `0.0001 MW` (causing false `Total < IT + Cooling` rejections). |
| **BUG-04** | **Confirmed Bug (Tier Classification)** | `app/core/calculations.py:calculate_power_metrics` (L238, L245, L248–253) | Rounds `pue` to 4 decimals before `classify_efficiency(pue)`, marking non-ideal configurations like `1000.04 / 1000` as `"Theoretical Ideal"`. Also formats `{pue:.2f}` in `pue_explanation`, creating contradictory text (`"PUE of 1.00 ... Status: Very Efficient"` for `1.004`). |
| **BUG-05** | **UI State Bug** | `app/static/js/app.js` (L621–628) | Delete button in Saved History is disabled before `deleteSavedConfiguration()` and lacks a `finally` block to re-enable on API error. |
| **BUG-06** | **Comparison Tie UX Bug** | `app/core/calculations.py` (L305–306) & `app/static/js/app.js` (L388–396) | When two distinct configs tie on `(pue, total_facility_power)`, `best_configuration` and `worst_configuration` pick the exact same name, rendering `"Most Efficient: X ... vs X ..."`. |
| **DEBT-01** | **UI/Backend Parity Gap** | `app/static/js/app.js` (L185–187) vs `app/schemas.py` (L46–51) | UI forces all 3 IT breakdown inputs to be non-empty, whereas backend permits omitting 1 or 2 breakdown fields. |
| **DEBT-02** | **DB Connection & Async Blocking** | `app/database/db.py` (L43) & `app/api/routes.py` (L208–289) | `get_connection()` invokes `init_db()` on every query; `async def` routes call blocking `sqlite3` directly without catching `sqlite3.Error`. |
| **DEBT-03** | **Documentation Drift** | `docs/architecture.md`, `README.md`, `docs/viva_guide.md` | `docs/architecture.md` schema/tree is outdated; `docs/viva_guide.md` is deleted in the working tree while still linked in `README.md`. |

---

## 28. Unused or Redundant Files Assessment

Every file in the repository was checked for references before evaluating disposability:

- **Unused Files:** **None.** Every `.py`, `.html`, `.css`, `.js`, `deploy/*`, and `tests/*` file is actively imported, served, tested, or referenced by documentation.
- **Unused Symbol:** `get_configuration_by_id` in `app/database/models.py` (lines 108–115) is never imported or invoked by any route or test (either wire up `GET /api/configurations/{id}` + tests or remove).
- **Redundant Runtime Artifact:** `data/configurations.db` (`12,288` bytes, 0 rows) is an empty runtime SQLite file present locally (properly gitignored via `data/`). Should **not** be committed; safe to leave untouched during read-only audit.
- **Deleted Tracked File:** `docs/viva_guide.md` is deleted (`D`) in the local working tree while still referenced by `README.md` line 244. The user should decide whether to restore it (`git checkout -- docs/viva_guide.md`) or stage its deletion and update `README.md`.
- **Redundant Test Dependencies in `requirements.txt`:** `pytest` and `httpx` are not needed at production runtime; separating them into `requirements-dev.txt` reduces deployment footprint.

---

## 29. Missing Features and Architectural Gaps

1. **Energy Units (`kWh`, `MWh`, `Wh`) & Time-Series Evaluation:** Only instantaneous/point-in-time power snapshots (`kW`, `MW`, `W`) are supported; there is no timestamped telemetry, seasonal/hourly PUE tracking, or energy integration over time.
2. **Cross-Unit Comparison Normalization:** Comparing a `500 kW` setup against a `0.5 MW` setup is blocked rather than normalized to a common base unit (`W` or `kW`).
3. **Export & Reporting:** No CSV/JSON export or printable audit report endpoint for calculated results or saved history.
4. **Authentication, Multi-Tenancy, & Audit Trail:** No user accounts, API keys, or tenant isolation around saved SQLite configurations.
5. **Containerization & CI/CD:** No `Dockerfile`, `docker-compose.yml`, linter/type-checker config (`ruff`, `mypy`, `pyproject.toml`), or GitHub Actions CI workflow.
6. **Production Observability & Security Layer:** No structured JSON logging, Prometheus/CloudWatch metrics, rate limiting, CORS config, security headers, or TLS termination template.
7. **Cost & Carbon Modelling (Future Domain Extension):** No optional electricity tariff ($\$/\text{kWh}$) or grid carbon-intensity inputs.

---

## 30. Risk Assessment

| Risk | Likelihood | Impact | Drivers |
|---|---|---|---|
| **Unauthenticated Data Tampering / Deletion in Cloud Deployment** | High (if exposed publicly) | High | `/api/configurations` allows unauthenticated `POST`/`DELETE` when deployed with `0.0.0.0:8000` open to `0.0.0.0/0` per `deployment.md`. |
| **Service Crash / DoS via Malformed Extreme Payload (`1e308`)** | Medium | High | Confirmed HTTP `500` (`decimal.InvalidOperation`) + absence of rate limiting and upper bounds. |
| **Plaintext Credential/Traffic Interception** | High (if accessed over public internet) | Medium | No HTTPS/TLS configuration in `deploy/nginx-data-centre-analyzer.conf` or `systemd`. |
| **Non-Reproducible Builds / Dependency Breakage** | Medium | Medium | Unpinned `>=` constraints in `requirements.txt` (plus `HTTP_422_UNPROCESSABLE_CONTENT` incompatible with older FastAPI near `0.115.0`). |
| **Single-Point Data Loss (SQLite on Local EBS)** | Medium | Medium | No automated backup/snapshot mechanism and no database migration framework. |
| **Silent User Confusion on Small MW Inputs** | Medium | Low–Medium | Client float drift (`0.1 + 0.2`) and premature 4-decimal rounding in `resolve_it_equipment_power()`. |

---

## 31. Prioritized Improvement Roadmap

### Priority 1 — Critical Fixes

| Issue ID | Priority | Category | Problem | Evidence | Proposed Solution | Expected Benefit | Dependencies | Est. Complexity |
|---|---|---|---|---|---|---|---|---|
| **P1-01** | Critical | Backend / Core Math | Unhandled `decimal.InvalidOperation` on extreme inputs returns HTTP `500` | `app/core/calculations.py:_round_decimal` (L96) | Set sane upper power bounds in `app/schemas.py` (e.g., `<= 1e9`), validate `Decimal` precision safely, and convert `InvalidOperation` to `ValueError` -> `422`. | Eliminates confirmed `500` crash on `POST /api/calculate` and `POST /api/compare`. | None | Low |
| **P1-02** | Critical | Core Math / Precision | Premature 4-decimal rounding breaks valid small MW inputs (`0.00004 MW` -> `0.0`) & misclassifies `1.00004` as `"Theoretical Ideal"` | `app/core/calculations.py` (L155, L185–188, L238, L245) | Keep full `Decimal` precision through `resolve_it_equipment_power()` and `calculate_power_metrics()`, classify `ideal` only when exact `total_dec == it_dec` (or `pue_dec == Decimal("1")`), and round only final serialized fields. | Guarantees mathematical fidelity across `W`, `kW`, and `MW` scales and accurate tier labels. | P1-01 | Low–Medium |
| **P1-03** | Critical | Frontend Validation | JS IEEE-754 float addition falsely rejects exact decimal inputs like `0.1 + 0.2 = 0.3 MW` | `app/static/js/app.js` (L199, L767) | Replace raw float `total < itPower + cooling` with scaled integer / fixed-decimal comparison (or epsilon/string-decimal helper) aligned with backend `Decimal`. | Restores parity with backend `Decimal` engine in the browser UI. | None | Low |
| **P1-04** | Critical | Security / Deployment | Publicly exposed HTTP endpoints have no TLS, auth, rate limiting, or security headers when deployed to EC2 | `deploy/nginx-data-centre-analyzer.conf`, `deploy/data-centre-analyzer.service`, `app/api/routes.py` | Add TLS (ALB + ACM or Nginx + Let's Encrypt), Nginx rate limiting & security headers, and optional API key / Basic Auth guard when `APP_ENV=production`. | Prevents unauthorized DB mutations, traffic sniffing, and trivial DoS on public cloud hosts. | AWS / Nginx access | Medium |

### Priority 2 — Important Improvements

| Issue ID | Priority | Category | Problem | Evidence | Proposed Solution | Expected Benefit | Dependencies | Est. Complexity |
|---|---|---|---|---|---|---|---|---|
| **P2-01** | High | Backend / Database | `get_connection()` runs `init_db()` on every request; `async def` routes block on `sqlite3` without `sqlite3.Error` handling | `app/database/db.py` (L43), `app/api/routes.py` (L208–289) | Call `init_db()` once in lifespan (or fallback flag), configure `PRAGMA busy_timeout` + `WAL`, use sync `def` routes (or `run_in_threadpool`), and catch `sqlite3.Error` to return `503`. | Faster DB operations, better concurrency, and graceful `503` errors instead of `500`. | None | Low–Medium |
| **P2-02** | High | Dependencies & Config | `requirements.txt` mixes test deps with runtime, uses unpinned `>=`, and references `HTTP_422_UNPROCESSABLE_CONTENT` | `requirements.txt`, `app/main.py` (L62), `app/api/routes.py` (L145) | Pin tested ranges (`fastapi>=0.118.0,<0.170` or lockfile), move `pytest`/`httpx` to `requirements-dev.txt`, and make `deploy/data-centre-analyzer.service` gracefully handle optional `.env` (`EnvironmentFile=-...`). | Prevents breaking installs on EC2/Docker and stabilizes `systemd` startups. | None | Low |
| **P2-03** | High | Frontend UX / Stability | Delete button stays disabled on error; comparison tie shows `"X vs X"`; UI requires all 3 IT breakdown inputs | `app/static/js/app.js` (L185–187, L388–396, L621–628), `app/core/calculations.py` (L305–306) | Add `finally` to `delBtn`, handle `pue_spread === 0` tie message cleanly in UI, and match backend partial-breakdown optionality. | Eliminates stuck UI states and confusing comparison banners. | None | Low |
| **P2-04** | High | Health Check & Observability | `/health` returns HTTP `200` even when `status == "degraded"`; no structured app logging | `app/api/routes.py` (L112–128), `app/main.py` | Return HTTP `503` (or configurable readiness endpoint `/ready`) when `database_ok=False` and configure structured `logging` respecting `settings.log_level`. | Enables reliable ALB/ECS health probing and CloudWatch log filtering. | None | Low |

### Priority 3 — Recommended Enhancements

| Issue ID | Priority | Category | Problem | Evidence | Proposed Solution | Expected Benefit | Dependencies | Est. Complexity |
|---|---|---|---|---|---|---|---|---|
| **P3-01** | Medium | Containerization | No Docker artifacts exist for reproducible builds or ECS/App Runner deployment | Repo root (missing `Dockerfile`, `docker-compose.yml`, `.dockerignore`) | Add multi-stage non-root `Dockerfile`, `.dockerignore`, and `docker-compose.yml` with `/app/data` volume and `HEALTHCHECK`. | Reproducible local/cloud builds and container-ready portability. | P2-02 | Low–Medium |
| **P3-02** | Medium | CI/CD & QA | No automated CI pipeline, linting, type checking, coverage reporting, or frontend/E2E tests | Repo root (no `.github/workflows/`), `tests/` | Add GitHub Actions workflow running `ruff`, `mypy`, `pytest --cov`, and expand unit/API/Playwright tests for edge cases (`1e308`, `0.00004`, DB failure, mobile UI). | Catches regressions and JS/backend mismatches automatically on every push. | P1-01..P1-03 | Medium |
| **P3-03** | Medium | Documentation | `docs/architecture.md` schema/tree is out of date; `docs/viva_guide.md` is deleted while linked in `README.md` | `docs/architecture.md` (L121–137), `README.md` (L244) | Sync `docs/architecture.md` with actual 18-column schema and files; either restore `docs/viva_guide.md` or update `README.md` links; add HTTPS & backup docs to `docs/deployment.md`. | Eliminates broken references and aligns docs with codebase. | None | Low |
| **P3-04** | Medium | Accessibility & Security | Missing skip link, chart `aria-label`s, table `<caption/scope>`, `prefers-reduced-motion`, and inline HTML styles block strict CSP | `app/templates/index.html`, `app/static/css/styles.css`, `app/static/js/app.js` | Move inline styles to CSS classes, add skip link, table scopes/captions, chart ARIA attributes, `forced-colors` focus outline, and reduced-motion checks. | Improves WCAG accessibility and enables strict `Content-Security-Policy`. | None | Low–Medium |
| **P3-05** | Medium | API / Performance | `GET /api/configurations` is unpaginated; `Add to Comparison` makes 2 sequential requests; unused `get_configuration_by_id` | `app/api/routes.py` (L208), `app/static/js/app.js` (L717), `app/database/models.py` (L108) | Add `limit`/`offset` query params to `GET /api/configurations`, remove redundant pre-validate call in `Add to Comparison`, and expose or remove `get_configuration_by_id`. | Bounded memory/response sizes and snappier UX. | None | Low |

### Priority 4 — Future Enhancements

| Issue ID | Priority | Category | Problem | Evidence | Proposed Solution | Expected Benefit | Dependencies | Est. Complexity |
|---|---|---|---|---|---|---|---|---|
| **P4-01** | Low | Domain Features | Instantaneous power only; no energy (`kWh`/`MWh`), unit auto-conversion, or cost/carbon metrics | `app/core/calculations.py` (`ALLOWED_POWER_UNITS`) | Add optional energy/time-interval inputs (`kWh`/`MWh`), cross-unit comparison normalization, and optional tariff/$\text{CO}_2$ factors. | Expands tool from snapshot calculator to operational energy & sustainability analyzer. | P1-02 | Medium–High |
| **P4-02** | Low | Cloud Scalability | Single-node SQLite cannot scale horizontally or survive instance loss without EBS backups | `app/database/db.py`, `deploy/data-centre-analyzer.service` | Abstract repository interface to support Amazon RDS (PostgreSQL) + Alembic migrations alongside SQLite fallback, and add CSV/JSON/PDF export + S3 archiving. | Enables multi-instance high availability and persistent audit reporting. | P2-01, P3-01 | High |

---

## 32. Recommended Future Architecture

The diagram below depicts the **proposed future AWS production architecture** (clearly separated from the existing implementation in Section 8):

```mermaid
flowchart TB
    Users["Users / Evaluators (HTTPS Browser / API Clients)"]
    ACM["AWS Certificate Manager (TLS Certs)"]
    ALB["Application Load Balancer (Public Subnets, HTTPS :443 -> HTTP)"]
    VPC["Amazon VPC (Public + Private Subnets)"]
    Compute["EC2 Auto Scaling / ECS Fargate (Dockerized FastAPI + Uvicorn, Private Subnet)"]
    RDS[("Amazon RDS PostgreSQL (Multi-AZ / Persistent Configs & Time-Series)")]
    S3[("Amazon S3 (Exports, Audit Reports & Backups)")]
    SSM["AWS Systems Manager (Parameter Store & Session Manager)"]
    CW["Amazon CloudWatch (Structured Logs, Metrics & Alarms)"]
    IAM["AWS IAM (Least-Privilege Task / Instance Roles)"]

    Users -->|"HTTPS :443"| ALB
    ACM -.->|"TLS Termination"| ALB
    ALB -->|"Health Check (/health) & Traffic"| Compute
    Compute -->|"TLS / Parameterized SQL"| RDS
    Compute -->|"Report / Backup Uploads"| S3
    Compute -->|"Stdout JSON Logs & Metrics"| CW
    SSM -.->|"Secrets & Env Config"| Compute
    IAM -.->|"Scoped Permissions"| Compute
    VPC -.->|"Security Group Isolation"| ALB
    VPC -.->|"Security Group Isolation"| Compute
    VPC -.->|"Security Group Isolation"| RDS
```

---

## 33. Overall Project Health Assessment

| Dimension | Rating | Summary Rationale |
|---|---|---|
| **Architecture & Modularity** | **8.5 / 10** | Crisp layering between FastAPI routes, Pydantic schemas, pure `Decimal` math core, rule engine, and optional SQLite storage. |
| **Calculation Accuracy (Normal Inputs)** | **8.5 / 10** | Exact `Decimal` formulas match PUE/DCiE definitions; penalized by confirmed edge-case rounding/extreme-value bugs (`0.00004`, `1.00004`, `1e308`, JS `0.1+0.2`). |
| **Code Quality & Maintainability** | **8.0 / 10** | Clean, well-documented, type-hinted Python and modular Vanilla JS; minor debt in repeated `init_db()`, sync SQLite inside `async def`, and unused `get_configuration_by_id`. |
| **Automated Testing** | **7.0 / 10** | All 31 backend/API tests pass cleanly in `0.63s`, but lack coverage measurement, extreme/sub-`0.0001` boundary tests, frontend/E2E tests, and CI automation. |
| **Security Posture** | **5.5 / 10** | Strong XSS and SQLi immunity, no leaked secrets, and strict `extra="forbid"` schemas; pulled down by missing auth, rate limiting, HTTPS, security headers, and `1e308` HTTP `500`. |
| **Cloud & DevOps Readiness** | **5.0 / 10** | Ready for single-node EC2 academic demo via `deploy/` templates, but lacks Docker, CI/CD, TLS, backups, structured logs, and production hardening. |
| **Documentation** | **7.5 / 10** | Comprehensive `README.md` and `deployment.md`, offset by schema drift in `docs/architecture.md` and uncommitted deletion of `docs/viva_guide.md`. |
| **Overall Project Health** | **7.2 / 10 (Solid Foundation, Pre-Production)** | Well-engineered for academic demonstration and local Ubuntu execution; requires P1/P2 fixes before public cloud exposure. |

---

## 34. Final Conclusion

The **Data Centre Efficiency Analyzer** exhibits strong foundational engineering: clear domain boundaries, deterministic recommendations grounded strictly in inputs, exact backend `Decimal` formulas for PUE and DCiE, XSS-safe DOM rendering, parameterized SQLite persistence, and a passing 31-test `pytest` suite.

To elevate the project from an **academic/single-node demonstration** to a **robust, cloud-ready web service**, development should proceed incrementally:
1. Resolve the four confirmed correctness/stability issues (**P1-01** to **P1-03**: `1e308` `InvalidOperation`, sub-`0.0001` rounding & near-ideal tier misclassification, and frontend IEEE-754 validation drift).
2. Harden SQLite connection/error handling, pin dependencies, and repair documentation drift (**P2-01** to **P2-03**, **P3-03**).
3. Introduce containerization (`Dockerfile`), CI testing (`pytest` + Playwright), HTTPS/TLS termination, rate limiting, and access controls (**P1-04**, **P3-01**, **P3-02**) prior to public AWS deployment.
