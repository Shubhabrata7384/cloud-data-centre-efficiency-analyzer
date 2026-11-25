# Cloud-Based Data Centre Power Consumption and Efficiency Analyzer

An interactive, production-hardened modular monolith built with **Python / FastAPI**, **Pydantic v2 (`pydantic-settings`)**, **React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + TanStack Query v5 + Chart.js v4**, and repository-backed **SQLite (WAL mode)** persistence to compute **PUE**, **DCiE**, and **Other Facility Power**, compare facility configurations, and deploy via Docker or Linux (`systemd` + Nginx HTTPS).

---

## Table of Contents

- [Project Overview](#project-overview)
- [Project Objectives](#project-objectives)
- [Key Features](#key-features)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Project Directory Structure](#project-directory-structure)
- [PUE and DCiE Calculation Methodology](#pue-and-dcie-calculation-methodology)
- [Frontend Architecture](#frontend-architecture)
- [Backend Architecture](#backend-architecture)
- [Database Architecture](#database-architecture)
- [API Documentation](#api-documentation)
- [Prerequisites](#prerequisites)
- [Installation and Setup](#installation-and-setup)
- [Environment Configuration](#environment-configuration)
- [Running the Application Locally](#running-the-application-locally)
- [Frontend and Backend Development Commands](#frontend-and-backend-development-commands)
- [Testing and Quality Assurance](#testing-and-quality-assurance)
- [Production Build](#production-build)
- [Deployment Instructions](#deployment-instructions)
- [Troubleshooting](#troubleshooting)
- [Security Considerations](#security-considerations)
- [Known Limitations](#known-limitations)
- [Future Improvements](#future-improvements)
- [Contributing and License](#contributing-and-license)

---

## Project Overview

Data centres consume substantial electricity not only for computing hardware (servers, storage, and networking) but also for cooling systems, power distribution, uninterruptible power supplies (UPS), and facility lighting. Without transparent separation between IT equipment load and infrastructure overhead, operators and capacity planners struggle to quantify waste, compare cooling upgrades, or evaluate standard efficiency metrics consistently.

The **Cloud-Based Data Centre Power Consumption and Efficiency Analyzer** solves this with a server-side, 50-digit `decimal.Decimal` calculation engine, a versioned FastAPI REST API, and an accessible **Light Operations Console** web interface served directly by FastAPI with strict Content Security Policy (CSP) and Subresource Integrity (SRI) protections.

---

## Project Objectives

- **Decimal-Exact Telemetry:** Eliminate IEEE-754 binary floating-point rounding drift (such as `0.1 + 0.2 !== 0.3`) across both browser validation (`decimal.js`) and server calculation (`decimal.Decimal`).
- **Transparent Power Attribution:** Separate **IT Equipment Power** (either as a direct total or as an optional partial/full breakdown of `Servers`, `Storage`, and `Networking`), **Cooling Power**, and derived **Other Facility Power**.
- **Consistent Industry Benchmarks:** Compute **Power Usage Effectiveness (PUE)**, **Data Centre Infrastructure Efficiency (DCiE)**, and largest-remainder percentage shares (`IT + Cooling + Other = 100.00%`), classifying efficiency on unrounded PUE values.
- **Scenario Comparison & Persistence:** Compare configurations side by side with tie detection and persist evaluated configurations in WAL-mode SQLite with versioned migrations and online backup tooling.
- **Production Hardening:** Enforce strict security headers, request body limits, host allowlisting, constant-time API-key authentication, and automated CI quality gates.

---

## Key Features

### Implemented Features
- **Power Efficiency Calculator (`Calculate` tab):**
  - Supports `kW`, `MW`, and `W` units with a consistent 1 Terawatt (`1 TW`) per-input physical ceiling.
  - Accepts either direct **IT Equipment Power** or an optional **IT Equipment Breakdown** (`Servers`, `Storage`, `Networking`) where blank subsystem fields stay omitted (`null`) rather than coerced to `0`, plus an optional direct-IT cross-check (`±0.0001` tolerance).
  - Live client-side preview of derived **Other Facility Power** (`Total - (IT + Cooling)`), one-click **Reference Example**, and **Clear** controls.
- **Results Telemetry & Visualizations:**
  - `ResultsToolbar` with configuration name, power unit badge, correlated `X-Request-ID`, **Send to Compare**, and **Save to History** actions.
  - Four KPI cards (`Total Facility Power`, `IT Equipment Power`, `Cooling Power`, `Other Facility Power`) with exact tabular formatting.
  - `PueInsightCard` displaying 4-decimal PUE, DCiE percentage, `Ideal: 1.0000` baseline, signed Decimal delta above ideal, natural-language explanation, and an accessible five-tier `PueTierLadder`.
  - Lazy-loaded Chart.js doughnut chart paired with a tabular power share breakdown (`100.00%`) and optional IT subsystem summary.
  - Deterministic rule-based efficiency, cooling, overhead, and dominant-IT-load recommendations.
- **Configuration Comparison (`Compare` tab):**
  - Side-by-side comparison of two facility profiles (`Configuration A` and `Configuration B`) in the UI under a shared power unit (the backend API supports 2 to 20 configurations).
  - Optional **Load from History** selector per slot when history storage is enabled and accessible.
  - Winner badge or explicit **Identical Efficiency (Tie)** detection (`is_tie`), `DeltaChips` (PUE spread, DCiE advantage, and facility power savings when IT loads are equal), comparison cards and summary table, lazy-loaded Chart.js PUE bar chart and stacked power breakdown chart, and comparative recommendations.
- **Configuration History (`History` tab):**
  - Paginated SQLite-backed persistence ordered newest-first (`10`, `25`, `50`, `100`, or `200` items per page; default `50`).
  - Reload saved entries into the calculator, push entries to comparison slots `A` / `B`, or delete entries with a confirmation modal and error recovery.
- **Health Monitoring & Operational Controls:**
  - Periodic readiness polling (`GET /health/ready` every 30 seconds) surfaced via a header `HealthBadge` (`Checking`, `Operational`, `Degraded`, `Unavailable`) and an alert `ServiceHealthBanner` with retry support.
  - Light/Dark theme toggle defaulting to **Light Operations Console** on fresh visits and persisting explicit user choices in `localStorage` (`dca-theme`).
  - Volatile in-memory operator API-key dialog (`AuthDialog`) for accessing protected history endpoints without persisting secrets in browser storage.

---

## Technology Stack

Versions below are verified against [pyproject.toml](pyproject.toml), [requirements.lock](requirements.lock), and [frontend/package-lock.json](frontend/package-lock.json).

| Layer | Technologies & Versions |
|---|---|
| **Runtime** | Python `>=3.12` (verified on `3.14.4`), Node.js `>=22.0.0` (`22.23.5` / `npm 10.9.9` for frontend build & tests) |
| **Backend Framework** | FastAPI `0.165.0`, Uvicorn `0.54.0`, Pydantic `2.14.4`, `pydantic-settings` `2.16.3`, Jinja2 `3.1.6`, `python-dotenv` `1.2.4` |
| **Database** | Python standard-library `sqlite3` (WAL mode, `CHECK` constraints, `TEXT` decimals, `PRAGMA user_version = 2` migrations) |
| **Frontend Core** | React `19.3.1`, React DOM `19.3.1`, TypeScript `5.7.3` (strict), Vite `6.4.6`, Tailwind CSS `4.3.5` (`@tailwindcss/vite`) |
| **Frontend Data & Forms** | TanStack Query `5.108.4`, React Hook Form `7.92.0`, Zod `4.6.7` (`zod/mini` with `jitless: true`), `decimal.js` `10.6.0` |
| **Visualization & UI** | Chart.js `4.6.2` (lazy-loaded chunk), Lucide React `1.80.0`, self-hosted `Inter Variable` `.woff2` fonts |
| **Testing & QA** | `pytest` `9.2.0`, `pytest-cov`, `hypothesis`, `httpx`, `ruff`, `mypy`, `pip-audit`, Vitest `3.2.7`, React Testing Library, Playwright `1.65.1`, `@axe-core/playwright`, ESLint `9.39.5`, Prettier `3.10.1` |
| **Deployment** | Multi-stage `Dockerfile` (`node:22-alpine` -> `python:3.14-slim`), `docker-compose.yml`, GitHub Actions CI, `systemd`, Nginx |

---

## System Architecture

The project is organized as a **modular layered monolith** inside a single deployable FastAPI service that serves both the versioned JSON REST API and the compiled React SPA shell.

```mermaid
flowchart LR
    Client["Browser / API Client"] -->|"HTTPS :443"| Nginx["Nginx Reverse Proxy<br/>(TLS, Rate Limit, 64 KiB Cap)"]
    Nginx -->|"HTTP 127.0.0.1:8000"| Uvicorn["Uvicorn ASGI (--workers 1)"]
    Uvicorn --> MW["ASGI Middleware Stack<br/>(RequestContext, SecurityHeaders/CSP,<br/>TrustedHost, BodyLimit, RateLimit)"]
    MW --> Web["Web SPA Router<br/>(app/api/web.py + SHA-384 SRI)"]
    MW --> Health["Health Router<br/>(/health/live, /health/ready, /health)"]
    MW --> API["Versioned API (/api/v1)<br/>& Legacy Aliases (/api)"]
    API --> Auth["API-Key Auth & DI<br/>(app/api/deps.py)"]
    API --> Schemas["Pydantic v2 Decimal Schemas<br/>(app/schemas/)"]
    Schemas --> Services["Application Services<br/>(app/services/)"]
    Services --> Core["Pure Decimal Domain Core<br/>(app/core/)"]
    Services --> Repo["ConfigurationRepository Protocol<br/>(app/repository/base.py)"]
    Repo --> SQLiteRepo["SqliteConfigurationRepository<br/>(WAL + SQL Migrations)"]
    SQLiteRepo --> DB[("SQLite DB<br/>data/configurations.db")]
```

### Architectural Boundaries
1. **Pure Domain Core (`app/core/`):** Zero dependencies on FastAPI, Pydantic, or SQLite. Implements 50-digit `Decimal` arithmetic, unit ceilings, PUE/DCiE calculations, tie-aware comparisons, and deterministic recommendation rules.
2. **Application Services (`app/services/`):** Coordinates domain evaluation and repository persistence without embedding HTTP or SQL details.
3. **Repository Layer (`app/repository/`):** Defines the `ConfigurationRepository` `Protocol` and implements `SqliteConfigurationRepository` with connection-per-operation cleanup, WAL mode, numbered SQL migrations, and online backup/restore CLI utilities.
4. **API & Middleware Layer (`app/api/`, `app/main.py`):** Applies pure ASGI perimeter middleware, constant-time API-key checks, unified JSON error envelopes, SPA serving with manifest-driven SHA-384 SRI, `/api/v1` endpoints, and deprecated `/api` aliases.
5. **Presentation Layer (`frontend/`, `app/templates/index.html`, `app/static/dist/`):** Builds into `app/static/dist/` via Vite and renders inside a `no-store` Jinja2 HTML shell carrying non-secret runtime flags (`data-history-auth-required`, `data-docs-enabled`, `data-app-version`, `data-build-id`).

---

## Project Directory Structure

```text
data-centre-efficiency-analyzer/
├── .github/
│   └── workflows/
│       └── ci.yml                             # Frontend, backend, coverage, audit, and Playwright E2E CI
├── app/
│   ├── __init__.py
│   ├── config.py                              # pydantic-settings configuration and prod security invariants
│   ├── logging_config.py                      # JSON (prod) / text (dev) logging + request_id context
│   ├── main.py                                # FastAPI factory, lifespan DB init, middleware, and routers
│   ├── api/
│   │   ├── __init__.py
│   │   ├── compat.py                          # Deprecated /api/* compatibility routes with Deprecation headers
│   │   ├── deps.py                            # Settings, repository, service DI, and constant-time API-key auth
│   │   ├── errors.py                          # Unified {detail, code, errors} JSON exception handlers
│   │   ├── mappers.py                         # Pydantic <-> domain/repository mappers
│   │   ├── middleware.py                      # RequestContext, SecurityHeaders/CSP, BodyLimit, RateLimit
│   │   ├── web.py                             # SPA shell routes + Vite manifest SHA-384 SRI loader
│   │   └── v1/
│   │       ├── __init__.py                    # /api/v1 router aggregation
│   │       ├── calculate.py                   # POST /api/v1/calculate
│   │       ├── compare.py                     # POST /api/v1/compare
│   │       ├── configurations.py              # GET/POST/DELETE /api/v1/configurations
│   │       └── health.py                      # GET /health/live, /health/ready, /health
│   ├── core/
│   │   ├── __init__.py
│   │   ├── calculations.py                    # Pure Decimal PUE/DCiE engine & unrounded classification
│   │   ├── comparison.py                      # Multi-configuration comparison & tie detection
│   │   ├── exceptions.py                      # DomainValidationError, CalculationRangeError
│   │   ├── numeric.py                         # 50-digit localcontext, rounding, largest-remainder shares
│   │   ├── recommendations.py                 # Deterministic single & comparison recommendation engine
│   │   └── units.py                           # W/kW/MW definitions and 1 TW ceilings
│   ├── repository/
│   │   ├── __init__.py
│   │   ├── backup.py                          # Online SQLite backup/restore CLI & integrity_check
│   │   ├── base.py                            # ConfigurationRepository Protocol & Decimal records
│   │   ├── errors.py                          # RepositoryError, RepositoryUnavailable, RepositoryIntegrityError
│   │   ├── sqlite_repo.py                     # WAL-mode SQLite adapter & PRAGMA user_version runner
│   │   └── migrations/
│   │       ├── 001_initial.sql                # Initial 18-column configurations table
│   │       └── 002_constraints.sql            # TEXT decimal columns, CHECK constraints, created_at index
│   ├── schemas/
│   │   ├── __init__.py
│   │   ├── common.py                          # Decimal validators, JsonDecimal, ErrorResponseSchema
│   │   ├── requests.py                        # PowerCalculationRequest, CompareConfigurationsRequest
│   │   └── responses.py                       # Response and paginated history schemas
│   ├── services/
│   │   ├── __init__.py
│   │   ├── efficiency_service.py              # Calculation and comparison orchestration
│   │   ├── history_service.py                 # History CRUD and readiness probe orchestration
│   │   └── recommendations.py                 # Compatibility re-export of app.core.recommendations
│   ├── static/
│   │   └── dist/                              # Vite production bundle (.vite/manifest.json, assets/, fonts/)
│   └── templates/
│       └── index.html                         # Jinja2 SPA shell with metadata & SHA-384 SRI tags
├── deploy/
│   ├── backup-sqlite.sh                       # Nightly online SQLite backup + optional S3 upload
│   ├── data-centre-analyzer.service           # Sandboxed systemd unit (single worker)
│   └── nginx-data-centre-analyzer.conf        # Nginx TLS, rate-limiting, 64 KiB cap, security headers
├── docs/                                      # Architecture, deployment, and implementation reports
├── frontend/
│   ├── index.html                             # Vite dev HTML entry
│   ├── package.json                           # Frontend dependencies and scripts
│   ├── package-lock.json
│   ├── playwright.config.ts                   # Chromium E2E configuration
│   ├── vite.config.ts                         # Vite + Tailwind v4 + Vitest + dev proxy config
│   ├── tsconfig.json                          # Strict TypeScript config
│   ├── eslint.config.js                       # Flat ESLint configuration
│   ├── public/
│   │   ├── favicon.svg
│   │   └── fonts/                             # Self-hosted Inter Variable WOFF2 subsets
│   ├── scripts/
│   │   ├── check-bundle-size.mjs              # Enforces gzip size budgets (130 KB JS / 60 KB charts / 30 KB CSS)
│   │   └── check-openapi-drift.mjs            # Verifies backend OpenAPI schema parity with frontend types/Zod
│   ├── src/
│   │   ├── App.tsx                            # Root workspace, QueryClientProvider, tab shell
│   │   ├── main.tsx                           # React 19 mount entry
│   │   ├── config/runtime.ts                  # Reads DOM meta/data-* runtime flags
│   │   ├── context/                           # AuthContext (volatile key), ThemeContext (light default)
│   │   ├── components/
│   │   │   ├── layout/                        # AppShell, BrandMark, Header, PageIntro, SkipLink, ThemeToggle
│   │   │   └── ui/                            # Badge, Button, Card, Dialog, EmptyState, ErrorBanner, Input, etc.
│   │   ├── features/
│   │   │   ├── calculator/                    # CalculatorForm, useCalculate
│   │   │   ├── comparison/                    # ComparisonPanel, ComparisonCharts, DeltaChips, TieBadge, useCompare
│   │   │   ├── health/                        # HealthBadge, ServiceHealthBanner, useReadiness
│   │   │   ├── history/                       # HistoryTable, AuthGate, DeleteDialog, Pagination, useHistory
│   │   │   └── results/                       # ResultsPanel, ResultsDetails, ResultsToolbar, KpiRow, PueInsightCard, PueTierLadder, ShareDonut, ShareDonutChart, Recommendations, useSaveConfiguration
│   │   ├── hooks/                             # usePrefersReducedMotion, useDebouncedValue
│   │   ├── lib/                               # api/, decimal.ts, errors.ts, format.ts, validation/, cn.ts
│   │   ├── query/queryClient.ts               # TanStack Query client & retry policies
│   │   └── styles/                            # tokens.css & globals.css
│   └── tests/
│       ├── setup.ts                           # Vitest jsdom & Testing Library setup
│       ├── unit/                              # decimal, errors, format unit tests
│       ├── components/                        # calculator, comparison, history, results component tests
│       └── e2e/                               # Playwright specs (smoke, accessibility, auth, comparison-tie, decimal-r15)
├── tests/                                     # Backend pytest suites
│   ├── api/                                   # v1 endpoints, auth, security headers, SPA serving
│   ├── regression/                            # Bug/edge-case regression suite
│   ├── repository/                            # SQLite WAL, migrations, backup/restore tests
│   ├── unit/                                  # Hypothesis property-based & numeric core tests
│   ├── test_api.py
│   ├── test_calculations.py
│   └── test_validation.py
├── .dockerignore
├── .env.example
├── .gitignore
├── Dockerfile
├── docker-compose.yml
├── pyproject.toml
├── requirements.txt
├── requirements-dev.txt
├── requirements.lock
├── requirements-dev.lock
└── run.py
```

---

## PUE and DCiE Calculation Methodology

All authoritative calculations run server-side in [`app/core/calculations.py`](app/core/calculations.py) and [`app/core/numeric.py`](app/core/numeric.py) inside an isolated 50-digit `decimal.Decimal` context (`ROUND_HALF_UP`, trapping `InvalidOperation`, `DivisionByZero`, and `Overflow`).

### 1. Core Formulas

- **IT Equipment Power Resolution:**
  - If no subsystem breakdown (`servers_power`, `storage_power`, `networking_power`) is supplied, `it_equipment_power` must be provided directly and be `> 0`.
  - If any subsystem field is supplied, omitted fields stay `None` (never coerced to `0`), each provided value must be `>= 0`, and their sum (`IT = Servers + Storage + Networking`) must be `> 0`. If `it_equipment_power` is also provided, `|it_equipment_power - breakdown_sum| <= 0.0001` (`IT_BREAKDOWN_TOLERANCE`).
- **Other Facility Power:**
  $$\text{Other Facility Power} = \text{Total Facility Power} - \text{IT Equipment Power} - \text{Cooling Power}$$
  Requires $\text{Cooling Power} \ge 0$, $\text{Total Facility Power} > 0$, and $\text{Total Facility Power} \ge \text{IT Equipment Power} + \text{Cooling Power}$.
- **Power Usage Effectiveness (PUE):**
  $$\text{PUE} = \frac{\text{Total Facility Power}}{\text{IT Equipment Power}}$$
  Theoretical ideal baseline is $\text{PUE} = 1.00$.
- **Data Centre Infrastructure Efficiency (DCiE):**
  $$\text{DCiE (\%)} = \left(\frac{\text{IT Equipment Power}}{\text{Total Facility Power}}\right) \times 100$$

### 2. Units, Physical Ceilings, and Rounding Policy

| Parameter | Implementation Value |
|---|---|
| **Supported Power Units** | `kW` (default), `MW`, `W` |
| **Physical Upper Ceiling (1 TW)** | `1,000,000,000,000 W` (`1e12`), `1,000,000,000 kW` (`1e9`), `1,000,000 MW` (`1e6`) |
| **Lower Floor** | No artificial positive floor beyond `> 0` for IT/total load and `>= 0` for cooling/subsystems |
| **Power Output Precision** | `6` decimal places (`ROUND_HALF_UP`) |
| **PUE Output Precision** | `4` decimal places (`ROUND_HALF_UP`) |
| **DCiE & Share Precision** | `2` decimal places (`ROUND_HALF_UP`) |
| **Share Allocation** | Largest-remainder allocation (`allocate_percentage_shares`) ensuring `IT + Cooling + Other = 100.00%` |

### 3. Efficiency Classification Thresholds

Classification in `classify_efficiency()` evaluates the **unrounded** `Decimal` PUE so borderline values (such as `1000.04 / 1000 = 1.00004`) are never misclassified as ideal:

| Unrounded PUE Range | `efficiency_tier` | `efficiency_status` |
|---|---|---|
| `PUE == 1` | `ideal` | `Theoretical Ideal` |
| `1 < PUE <= 1.20` | `very_efficient` | `Very Efficient` |
| `1.20 < PUE <= 1.50` | `efficient` | `Efficient` |
| `1.50 < PUE <= 2.00` | `moderate` | `Moderate` |
| `PUE > 2.00` | `inefficient` | `Inefficient` |

### 4. Multi-Configuration Comparison Rules

`compare_configurations()` requires at least 2 configurations sharing the same `unit` and distinct case-insensitive names (`configuration_name`). It ranks by `(raw_pue, total_facility_power)`, sets `is_tie = (best.raw_pue == worst.raw_pue)`, computes `pue_spread` and `dcie_spread`, and computes `facility_power_difference` only when all compared configurations share identical `it_equipment_power` (`equal_it_load = true`).

---

## Frontend Architecture

- **Entry & State Management:** [`frontend/src/main.tsx`](frontend/src/main.tsx) mounts [`App.tsx`](frontend/src/App.tsx) wrapped in `QueryClientProvider` (TanStack Query v5), `ThemeProvider`, `AuthProvider`, and `ToastProvider`. View switching between `Calculate`, `Compare`, and `History` is controlled by React tab state (`TabBar` with arrow/Home/End keyboard navigation).
- **Form Handling & Validation:** `CalculatorForm` and `ComparisonPanel` use `react-hook-form` with `zodResolver` and `zod/mini` configured with `config({ jitless: true })` so Zod never invokes `new Function()` under strict `script-src 'self'` CSP. Client-side numeric validation mirrors backend 50-digit rules via `decimal.js`.
- **API Client & Resilience:** [`frontend/src/lib/api/client.ts`](frontend/src/lib/api/client.ts) restricts requests to `/api/v1/*` and `/health*`, enforces a `60 KiB` client body safety cap (below the server's `64 KiB` limit), attaches `X-Request-ID`, applies a `15s` request timeout, validates responses with Zod schemas, and parses unified `ApiError` payloads including `Retry-After` cooldown countdowns on `429`.
- **Code Splitting & Charts:** `ComparisonPanel`, `HistoryTable`, `AuthDialog`, `ResultsDetails`, `ShareDonutChart`, `ComparisonCharts`, `ErrorBanner`, `ToastViewport`, and `ServiceHealthBanner` are dynamically imported via `React.lazy()`. Chart.js v4 is isolated in a separate `charts` Rollup chunk and never included in the initial JS bundle.
- **Theming & Accessibility:** [`frontend/src/styles/tokens.css`](frontend/src/styles/tokens.css) defines semantic light/dark CSS custom properties read by both Tailwind v4 utilities and Chart.js canvas components. Accessibility features include a skip link, `<nav>` landmarks, single `<h1>` per active view, native `<dialog>` focus trapping, `aria-live` status regions, `prefers-reduced-motion` support, and self-hosted `Inter Variable` fonts.

---

## Backend Architecture

- **Application Factory ([`app/main.py`](app/main.py)):** `create_app()` configures logging, registers `lifespan` SQLite initialization/migration, mounts `/static`, attaches routers (`web_router`, `health_router`, `v1_router`, `compat_router`), and registers unified exception handlers.
- **ASGI Middleware Stack (outermost to innermost):**
  1. `RequestContextMiddleware`: Generates/validates `X-Request-ID`, binds `request_id_ctx`, and logs method, path, status, latency, and proxy-aware client IP.
  2. `SecurityHeadersMiddleware`: Injects `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Content-Security-Policy` (or dev HMR relaxation only when `APP_ENV=development` and `VITE_HMR_CSP=true`), and conditional HSTS over HTTPS.
  3. `TrustedHostMiddleware`: Enforces `ALLOWED_HOSTS`.
  4. `RequestBodyLimitMiddleware`: Enforces `MAX_BODY_BYTES` (default `65536`) on both `Content-Length` headers and streamed request chunks (`413 PAYLOAD_TOO_LARGE`).
  5. `RateLimitMiddleware`: Optional in-process sliding-window rate limiter (`RATE_LIMIT_ENABLED`) with separate general and `/configurations` write limits (`429 RATE_LIMIT_EXCEEDED` + `Retry-After`).
- **Authentication ([`app/api/deps.py`](app/api/deps.py)):** Constant-time `hmac.compare_digest` verification of `X-API-Key` or `Authorization: Bearer <key>` across `API_KEYS` (full access) and `READONLY_API_KEYS` (permitted on `GET` history and compute when enabled; denied `403 FORBIDDEN` on `POST`/`DELETE /configurations`).
- **Concurrency Model:** Compute routes (`POST /api/v1/calculate`, `POST /api/v1/compare`) are `async def`; synchronous SQLite routes (`/health/ready`, `/api/v1/configurations*`) use regular `def` handlers so FastAPI dispatches them to AnyIO's worker threadpool.

---

## Database Architecture

Persistence is implemented by [`SqliteConfigurationRepository`](app/repository/sqlite_repo.py) behind the PostgreSQL-ready [`ConfigurationRepository`](app/repository/base.py) `Protocol`.

- **SQLite Pragmas:** `PRAGMA journal_mode=WAL` (configured during initialization), `PRAGMA busy_timeout=5000`, `PRAGMA foreign_keys=ON`, and `PRAGMA synchronous=NORMAL` per connection with explicit commit/rollback/close.
- **Versioned Migrations (`PRAGMA user_version`):**
  - `001_initial.sql` (`user_version = 1`): Initial 18-column `configurations` table.
  - `002_constraints.sql` (`user_version = 2`): Rebuilds `configurations` storing exact fixed-point `TEXT` strings for all power, PUE, DCiE, and share columns, enforces SQL `CHECK` constraints (`unit IN ('kW', 'MW', 'W')`, positive IT/total power, non-negative cooling/other/subsystems, `pue >= 1.0`, `0 <= dcie <= 100`, valid `efficiency_tier`), and creates `idx_configurations_created_at` on `created_at`.
  - Existing pre-v2 databases are automatically backed up with `sqlite3.Connection.backup()` prior to migration.
- **Online Backup & Restore CLI:** `python -m app.repository.backup backup --source ... --dest ...` and `restore --backup ... --target ...` run `PRAGMA integrity_check` before and after operations.

---

## API Documentation

### Web SPA & Health Routes

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/`, `/compare`, `/history`, `/settings` | Public | Serves Jinja2 React SPA HTML shell (`Cache-Control: no-store`, SHA-384 SRI); redirects to `/app` if `SERVE_SPA_AT_ROOT=false` |
| `GET` | `/app`, `/app/{full_path}` | Public | Preview SPA route when `SERVE_SPA_AT_ROOT=false`; redirects to root otherwise |
| `GET` | `/health/live` | Public | Process liveness probe (`200 OK`: `{"status": "alive", "service": ..., "environment": ...}`) |
| `GET` | `/health/ready` | Public | Readiness probe running a zero-mutation SQLite write transaction (`200` healthy/disabled, `503` degraded) |
| `GET` | `/health` | Public | Readiness alias for `/health/ready` |

### Versioned JSON API (`/api/v1`)

| Method | Endpoint | Auth (`development` default / `production` default) | Description |
|---|---|---|---|
| `POST` | `/api/v1/calculate` | Public (`REQUIRE_AUTH_FOR_COMPUTE=false`) | Compute PUE, DCiE, shares, classification, and recommendations |
| `POST` | `/api/v1/compare` | Public (`REQUIRE_AUTH_FOR_COMPUTE=false`) | Compare `2–20` named configurations in a uniform unit |
| `GET` | `/api/v1/configurations` | Open in dev / `API_KEYS` or `READONLY_API_KEYS` in prod | Paginated history (`limit`: `1..200`, default `50`; `offset >= 0`) |
| `GET` | `/api/v1/configurations/{config_id}` | Open in dev / `API_KEYS` or `READONLY_API_KEYS` in prod | Fetch one saved configuration (`config_id > 0`) |
| `POST` | `/api/v1/configurations` | Open in dev / `API_KEYS` only in prod | Calculate server-side and persist (`201 Created` + `Location` header) |
| `DELETE` | `/api/v1/configurations/{config_id}` | Open in dev / `API_KEYS` only in prod | Delete saved configuration (`config_id > 0`) |

### Legacy Compatibility Aliases (`/api/*`)

`/api/calculate`, `/api/compare`, `/api/configurations`, and `/api/configurations/{config_id}` remain active with `Deprecation: true` and `Link: </api/v1/...>; rel="successor-version"` response headers (`GET /api/configurations` preserves the legacy `{enabled, count, configurations}` shape).

### Standard Error Envelope

All `4xx` and `5xx` errors return:

```json
{
  "detail": "Human-readable error summary",
  "code": "VALIDATION_ERROR",
  "errors": [
    {
      "field": "total_facility_power",
      "message": "Total facility power must be greater than or equal to IT equipment power plus cooling power."
    }
  ]
}
```

### Example Request (`POST /api/v1/calculate`)

```bash
curl -X POST http://127.0.0.1:8000/api/v1/calculate \
  -H "Content-Type: application/json" \
  -d '{
    "configuration_name": "Reference Data Centre",
    "unit": "kW",
    "servers_power": "350",
    "storage_power": "100",
    "networking_power": "50",
    "cooling_power": "200",
    "total_facility_power": "800"
  }'
```

---

## Prerequisites

- **Python** `3.12+` (with `venv` and `pip`)
- **Node.js** `22+` and `npm` (required to build the React SPA into `app/static/dist/` or run frontend tests)
- **Docker & Docker Compose** (optional, for containerized execution)

---

## Installation and Setup

```bash
# 1. Create and activate Python virtual environment
python3 -m venv .venv
source .venv/bin/activate

# 2. Install locked Python dependencies (use requirements.lock for runtime-only)
pip install --upgrade pip
pip install -r requirements-dev.lock

# 3. Copy environment template
cp .env.example .env

# 4. Install frontend dependencies and build the SPA bundle into app/static/dist/
cd frontend
npm ci
npm run build
cd ..
```

---

## Environment Configuration

Settings are loaded via [`app/config.py`](app/config.py) from environment variables and `.env` (template in [`.env.example`](.env.example)):

| Variable | Default (`.env.example` / `Settings`) | Description |
|---|---|---|
| `APP_NAME` | `Cloud-Based Data Centre Power Consumption and Efficiency Analyzer` | Service and page title |
| `APP_VERSION` | `2.0.0` | Application version exposed in HTML `data-app-version` |
| `BUILD_ID` | `local` | Build identifier exposed in HTML `data-build-id` |
| `APP_ENV` | `development` | `development`, `test`, `staging`, or `production` |
| `LOG_LEVEL` | `info` | `critical`, `error`, `warning`, `info`, or `debug` |
| `LOG_FORMAT` | `auto` | `auto` (`json` in production, `text` otherwise), `json`, or `text` |
| `ENABLE_SPA` | `true` | Serve React SPA HTML routes |
| `SERVE_SPA_AT_ROOT` | `true` | Serve SPA at `/` (`false` serves at `/app` and redirects `/`) |
| `VITE_HMR_CSP` | `false` | Relaxes CSP for Vite HMR only when `APP_ENV=development` **and** `VITE_HMR_CSP=true` |
| `HOST` | `127.0.0.1` | Server bind address (`0.0.0.0` inside Docker) |
| `PORT` | `8000` | Server port (`1..65535`) |
| `ENABLE_HISTORY_DB` | `true` | Enable/disable SQLite persistence |
| `DATABASE_PATH` | `data/configurations.db` | SQLite database path (relative paths resolve from repo root) |
| `API_KEYS` | `""` | Comma-separated or JSON list of full-access API keys (**required** in production if history or compute auth is active) |
| `READONLY_API_KEYS` | `""` | Comma-separated or JSON list of read-only API keys (`GET` allowed, writes return `403`) |
| `REQUIRE_AUTH_FOR_HISTORY` | `None` (`true` in prod, `false` in dev) | Require API key for `/configurations*` |
| `REQUIRE_AUTH_FOR_COMPUTE` | `false` | Require API key for `/calculate` and `/compare` |
| `ALLOWED_HOSTS` | `127.0.0.1,localhost,testserver` (prod fallback: `127.0.0.1,localhost`) | Host header allowlist enforced by `TrustedHostMiddleware` |
| `TRUSTED_PROXIES` | `127.0.0.1` | Proxy IPs trusted for `X-Forwarded-For` and `X-Forwarded-Proto` |
| `ENABLE_DOCS` | `None` (`false` in prod, `true` in dev) | Exposes `/docs`, `/redoc`, and `/openapi.json` when enabled |
| `MAX_BODY_BYTES` | `65536` | Request payload cap (`1024..10485760` bytes) |
| `RATE_LIMIT_ENABLED` | `false` | Enables in-process sliding-window rate limiter |
| `RATE_LIMIT_REQUESTS_PER_MINUTE` | `120` | General endpoint limit per IP per minute |
| `RATE_LIMIT_WRITE_PER_MINUTE` | `30` | Write limit on `/configurations` mutations per IP per minute |
| `HSTS_ENABLED` | `true` | Emits `Strict-Transport-Security` when request scheme/forwarded-proto is HTTPS |

> **Production Startup Invariant:** Setting `APP_ENV=production` without `API_KEYS` fails startup validation unless `REQUIRE_AUTH_FOR_HISTORY=false` and `REQUIRE_AUTH_FOR_COMPUTE=false` are explicitly set.

---

## Running the Application Locally

### Integrated FastAPI + Prebuilt SPA (Recommended)

```bash
# Ensure frontend has been built into app/static/dist/
source .venv/bin/activate
python run.py
```

Open `http://127.0.0.1:8000` in your browser (`http://127.0.0.1:8000/docs` for Swagger UI when `APP_ENV=development`).

### Hot-Reload Frontend Development (Vite + FastAPI)

```bash
# Terminal 1: Start FastAPI with dev HMR CSP enabled
APP_ENV=development VITE_HMR_CSP=true .venv/bin/python run.py

# Terminal 2: Start Vite dev server on :5173 (proxies /api/* and /health/* to :8000)
cd frontend
npm run dev
```

Open `http://localhost:5173`. Set `VITE_API_TARGET` if the backend runs on a non-default URL.

---

## Frontend and Backend Development Commands

### Frontend (`cd frontend`)

| Command | Purpose |
|---|---|
| `npm run dev` | Start Vite dev server on port `5173` |
| `npm run build` | Run `tsc --noEmit` and build SPA into `../app/static/dist` |
| `npm run preview` | Preview built bundle locally |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint across TypeScript/TSX sources |
| `npm run format` / `npm run format:check` | Format or verify Prettier formatting |
| `npm run test` / `npm run test:coverage` | Run Vitest unit & component tests (with V8 coverage) |
| `npm run check:size` | Verify bundle gzip budgets (`130 KB` initial JS, `60 KB` charts, `30 KB` CSS) |
| `npm run check:openapi` | Verify OpenAPI schema parity between FastAPI and frontend TS/Zod |
| `npm run test:e2e` | Run Playwright Chromium E2E & `@axe-core/playwright` WCAG 2.2 AA tests |

### Backend (project root)

| Command | Purpose |
|---|---|
| `.venv/bin/python run.py` | Start Uvicorn (with auto-reload when `APP_ENV=development`) |
| `.venv/bin/ruff check .` | Run Ruff linter |
| `.venv/bin/ruff format --check .` | Check Python formatting |
| `.venv/bin/mypy app` | Run strict Mypy type checks (with `pydantic.mypy`) |
| `.venv/bin/pytest --cov=app --cov-report=term-missing` | Run backend pytest suite with branch coverage |
| `.venv/bin/pip-audit -r requirements.lock` | Audit locked Python runtime dependencies |
| `.venv/bin/python -m app.repository.backup backup --source data/configurations.db` | Create and verify an online SQLite backup |

---

## Testing and Quality Assurance

All automated checks match the CI pipeline in [`.github/workflows/ci.yml`](.github/workflows/ci.yml):

- **Backend Test Suite (`tests/`):** 73 pytest tests covering `app/core/` (including Hypothesis property-based tests), Pydantic request/response validation, SQLite repository WAL/migrations/backup, API v1 + deprecated compatibility routes, API-key authorization, security headers/CSP, rate limiting, and SPA manifest/SRI serving.
- **Frontend Unit & Component Suite (`frontend/tests/unit/`, `frontend/tests/components/`):** 31 Vitest + React Testing Library tests covering `decimal.ts`, `errors.ts`, `format.ts`, `CalculatorForm`, `ResultsPanel`, `ComparisonPanel`, and `HistoryTable`.
- **End-to-End & Accessibility Suite (`frontend/tests/e2e/`):** 5 Playwright Chromium specs spawning a live Uvicorn server to verify full dashboard flows, `0.1 + 0.2 = 0.3` Decimal precision (`decimal-r15`), comparison winner/tie states, production API-key gating (`401`/`403`/`503` recovery), strict CSP compliance, responsive layout (`1280px`, `768px`, `360px`), and WCAG 2.2 AA accessibility via `@axe-core/playwright`.

---

## Production Build

```bash
# 1. Build optimized frontend assets into app/static/dist/
cd frontend
npm ci
npm run build
npm run check:size
cd ..

# 2. Run FastAPI in production mode (single worker for SQLite)
APP_ENV=production \
API_KEYS="replace-with-strong-secret-key" \
ALLOWED_HOSTS="your-domain.example,127.0.0.1" \
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1 --proxy-headers --forwarded-allow-ips=127.0.0.1
```

---

## Deployment Instructions

### Docker & Docker Compose

```bash
# Build multi-stage image and run on http://127.0.0.1:8000
docker compose up --build -d

# Verify liveness and readiness
curl -fsS http://127.0.0.1:8000/health/live
curl -fsS http://127.0.0.1:8000/health/ready
```

[`Dockerfile`](Dockerfile) builds the React SPA in `node:22-alpine`, installs `requirements.lock` into `python:3.14-slim`, runs as non-root `appuser` with `--workers 1`, persists SQLite in `/app/data`, and includes a `HEALTHCHECK` against `/health/live`. When running `docker compose` with `APP_ENV=production`, pass `API_KEYS` and `ALLOWED_HOSTS` via environment variables or `.env`.

### Bare-Metal Linux / AWS EC2 (`systemd` + Nginx HTTPS)

See [`docs/deployment.md`](docs/deployment.md) for the complete deployment walkthrough using:
- [`deploy/data-centre-analyzer.service`](deploy/data-centre-analyzer.service) (hardened single-worker `systemd` service bound to `127.0.0.1:8000`)
- [`deploy/nginx-data-centre-analyzer.conf`](deploy/nginx-data-centre-analyzer.conf) (TLS termination, HTTP-to-HTTPS redirect, immutable `/static/dist/assets/` caching, rate limiting, `64k` body cap, security headers)
- [`deploy/backup-sqlite.sh`](deploy/backup-sqlite.sh) (online SQLite backup + optional S3 upload + retention cleanup)

---

## Troubleshooting

| Symptom | Likely Cause & Resolution |
|---|---|
| `503 Service Unavailable: React SPA build artifacts are missing.` | `app/static/dist/.vite/manifest.json` has not been built. Run `cd frontend && npm ci && npm run build`. |
| Startup `ValidationError` in `APP_ENV=production` | `API_KEYS` is empty while `REQUIRE_AUTH_FOR_HISTORY` or `REQUIRE_AUTH_FOR_COMPUTE` is active. Set `API_KEYS` in `.env` or environment. |
| `400 Invalid Host header` | Request `Host` header is missing from `ALLOWED_HOSTS`. Add your hostname/IP to `ALLOWED_HOSTS` (or `127.0.0.1,localhost`). |
| History tab shows **Read-Only Mode · API Key Required** | Running in `production` (or `REQUIRE_AUTH_FOR_HISTORY=true`). Click **Connect API Key** and supply a valid key from `API_KEYS` or `READONLY_API_KEYS`. |
| `403 FORBIDDEN` when saving or deleting in History | Connected key belongs to `READONLY_API_KEYS`. Switch to a write-capable key from `API_KEYS`. |
| `422` on IT breakdown + direct IT input | `it_equipment_power` differs from `servers_power + storage_power + networking_power` by more than `0.0001`. Leave direct IT blank or match the sum. |
| Playwright E2E fails with missing browser | Install Chromium system browser dependencies via `cd frontend && npx playwright install chromium --with-deps`. |

---

## Security Considerations

- **No Secrets in Client Bundles or HTML:** `API_KEYS` and `READONLY_API_KEYS` stay strictly server-side. The browser `AuthDialog` holds user-entered keys in volatile React state only (cleared on refresh or **Lock**; never written to `localStorage`, `sessionStorage`, or cookies).
- **Strict CSP & SRI:** Default CSP enforces `default-src 'self'`, `script-src 'self'`, `style-src 'self'`, `object-src 'none'`, and `frame-ancestors 'none'`. [`app/api/web.py`](app/api/web.py) computes SHA-384 Subresource Integrity hashes from `.vite/manifest.json` at runtime.
- **Input & Payload Guards:** Strict `extra="forbid"` Pydantic models, rejection of `NaN`/`Infinity`/booleans, `1 TW` physical ceilings, `64 KiB` request body limits, constant-time API-key verification, and optional rate limiting.
- **Docs Disabled in Production:** `/docs`, `/redoc`, and `/openapi.json` return `404` when `APP_ENV=production` unless `ENABLE_DOCS=true`.

---

## Known Limitations

- **2-Slot Comparison UI:** While `POST /api/v1/compare` accepts `2` to `20` configurations, the React `ComparisonPanel` UI currently provides two comparison slots (`Configuration A` and `Configuration B`).
- **Tab-State Navigation Only:** FastAPI routes `/`, `/compare`, `/history`, and `/settings` all serve the SPA entry shell, and [`App.tsx`](frontend/src/App.tsx) manages active views via in-memory tab state without reading `window.location.pathname`; there is no dedicated Settings page/tab in the UI.
- **No Data Export:** CSV, JSON, or PDF report export/download functionality is not implemented.
- **Single-Node SQLite Persistence:** Default persistence uses local SQLite with `--workers 1`; multi-instance horizontal scaling would require implementing an external database adapter (e.g., PostgreSQL) for `ConfigurationRepository`.
- **Tight Initial JS Budget Headroom:** `frontend/scripts/check-bundle-size.mjs` enforces a `130 KB` gzip cap on the initial JS bundle (`129.94 KB` currently used).

---

## Future Improvements

- Implement a PostgreSQL `ConfigurationRepository` adapter to support multi-worker and multi-instance deployments.
- Extend `ComparisonPanel` to dynamically add/remove up to 20 comparison configurations in the UI.
- Sync URL paths (`/`, `/compare`, `/history`) with active tabs or remove unused `/settings` route aliasing.
- Add client/server CSV or JSON export for calculation and comparison reports.
- Split non-calculator Zod schemas out of `frontend/src/lib/validation/schemas.ts` to increase initial JS bundle budget headroom, and remove unused `frontend/src/hooks/useDebouncedValue.ts` if not needed.

---

## Contributing and License

- No `CONTRIBUTING.md` or `LICENSE` file is currently present in the repository. Add an explicit license file before distributing or open-sourcing the project.
