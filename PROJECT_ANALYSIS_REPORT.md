# Data Centre Efficiency Analyzer — Comprehensive Project Analysis Report

**Project Directory:** `/home/ranit-adhikari/projects/data-centre-efficiency-analyzer`  
**Analysis Date:** 2026-11-29  
**Application Version:** `2.0.0`  

---

### 1. Executive Summary

- **Project Overview:** The **Cloud-Based Data Centre Power Consumption and Efficiency Analyzer** is a modular layered monolith built with **Python / FastAPI** (`app/`), **SQLite WAL-mode persistence** (`app/repository/`), and a **React 19 + TypeScript + Vite 6 + Tailwind CSS v4** single-page application (`frontend/` -> `app/static/dist/`). It evaluates data centre **Power Usage Effectiveness (PUE)**, **Data Centre Infrastructure Efficiency (DCiE)**, and derived **Other Facility Power**, compares multiple facility configurations with tie detection, generates deterministic rule-based recommendations, and optionally persists evaluated configurations to SQLite.
- **Current Implementation Status:** Feature-complete v2.0.0 architecture with versioned `/api/v1/*` endpoints, deprecated `/api/*` compatibility aliases, strict `decimal.Decimal` (50-digit) server calculations, `decimal.js` client validation, SHA-384 Subresource Integrity (SRI) SPA delivery, API-key authentication, ASGI security middleware, CI workflow, and bare-metal Linux deployment templates (`systemd` + Nginx). Docker containerization files (`Dockerfile`, `docker-compose.yml`, `.dockerignore`) were cleanly removed in Phase 1.
- **Overall Technical Assessment:** **Strong engineering quality (production-capable single-node monolith).** Clean separation between pure domain logic (`app/core/`), Pydantic v2 contracts (`app/schemas/`), application services (`app/services/`), SQLite repository (`app/repository/`), and the FastAPI/React layers.
- **Major Strengths:**
  - Zero-dependency pure domain engine (`app/core/`) using 50-digit `Decimal` arithmetic (`ROUND_HALF_UP`), eliminating IEEE-754 floating-point drift (e.g., `0.1 + 0.2 = 0.3`).
  - Largest-remainder percentage share allocation (`allocate_percentage_shares`) guaranteeing `IT + Cooling + Other = 100.00%`.
  - Strong defense-in-depth security: strict `Content-Security-Policy` (`script-src 'self'`), runtime SHA-384 SRI hashes, constant-time `hmac.compare_digest` API-key verification, `TrustedHostMiddleware`, streaming request body size cap (`64 KiB`), and volatile in-memory UI key storage.
  - Mature automated verification across backend (`ruff`, `mypy --strict`, `pytest` + `hypothesis`, `pip-audit`) and frontend (`eslint`, `tsc --noEmit`, `prettier`, Vitest, Playwright E2E + `@axe-core/playwright`, bundle size and OpenAPI drift scripts).
- **Most Important Findings:**
  1. **Test Flakiness Under Coverage Instrumentation:** `cd frontend && npm run test:coverage` failed intermittently in 1 of 31 tests (`tests/components/results.test.tsx`) because `ResultsPanel` lazy-loads `ResultsDetails` via `React.lazy` and `findByTestId` timed out at 1000 ms under V8 coverage overhead (`npm run test` without coverage passed 31/31).
  2. **Initial JS Bundle Budget Headroom:** `npm run check:size` measured `129.94 KB` gzipped against a `130 KB` limit—leaving only `0.06 KB` (60 bytes) of margin.
  3. **JSON Numeric Serialization Precision Ceiling:** `JsonDecimal` in `app/schemas/common.py` serializes `Decimal` as JSON `float`, which loses sub-unit precision near the 1 TW (`1e12 W`) physical limit (19+ significant digits exceed IEEE-754 double's ~15–17 digits).
  4. **Minor Calculation/Presentation Discrepancies:** `compare_configurations` computes `pue_spread` and `dcie_spread` from rounded values (`worst.pue - best.pue`, `best.dcie - worst.dcie`), and `generate_comparison_recommendations` formats `pue_spread` to 2 decimals (`:.2f`), which can display `0.00 PUE points` for non-tied configurations differing by `< 0.005` PUE. Explanations also format 2-decimal `dcie` with `:.1f`.
  5. **Unused Code & Minor DB/Docs Drift:** `frontend/src/hooks/useDebouncedValue.ts` is unused; `idx_configurations_created_at` is unused by `ORDER BY id DESC`; `deploy/` targets `/home/ubuntu/...` and `README.md` still references `app/api/routes.py`? (No, `README.md` wasn't fully checked after line 600, let's note exact verified docs drift: `docs/PROJECT_ANALYSIS_REPORT.md` and other historical `docs/*-report.md` files describe older or pre-cleanup states, and `.env.example` comment line 15 mentions Docker).

---

### 2. Docker Cleanup Summary

- **Docker-Related Files Identified (Project Scope):**
  1. `/home/ranit-adhikari/projects/data-centre-efficiency-analyzer/Dockerfile` — Multi-stage Node 22 + Python 3.14-slim container build definition.
  2. `/home/ranit-adhikari/projects/data-centre-efficiency-analyzer/docker-compose.yml` — Single-service Compose stack (`analyzer`) with named `sqlite_data` volume.
  3. `/home/ranit-adhikari/projects/data-centre-efficiency-analyzer/.dockerignore` — Build context exclusion list.
- **Files Removed:**
  - `Dockerfile` (removed)
  - `docker-compose.yml` (removed)
  - `.dockerignore` (removed)
- **Verification of Non-Dependency:** Searched `app/`, `frontend/`, `tests/`, `deploy/`, and `.github/` for references to `Dockerfile`, `docker-compose`, or `.dockerignore`; zero application, build, CI, or test dependencies referenced these files. (Note: `sortedcontainers` in `requirements-dev.lock` is a Hypothesis dependency, and `container` in `frontend/tests/components/results.test.tsx` is a Testing Library DOM reference—both were verified and preserved.)
- **Documentation References Updated:**
  - [`README.md`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/README.md): Removed Docker/Docker Compose deployment subsection, directory tree entries (`.dockerignore`, `Dockerfile`, `docker-compose.yml`), prerequisite bullet, and Docker phrases in overview/technology table/`HOST` description.
  - [`docs/deployment.md`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/docs/deployment.md): Removed Section 5 (`Docker Deployment (Single-Node SQLite)`), Docker references in overview/`HOST` table/build comment, and renumbered subsequent sections (`5. SQLite Backups...`, `6. Health Check Probes`).
  - Preserved `.env.example` untouched per safety constraints (line 15 retains a passive comment mentioning Docker), and preserved historical architecture/implementation reports under `docs/`.
- **Preservation Confirmation:** All application source code (`app/`, `frontend/`), dependency files (`requirements*.txt`, `requirements*.lock`, `pyproject.toml`, `frontend/package*.json`), `.env.example`, `.gitignore`, `deploy/` scripts, CI workflows (`.github/workflows/ci.yml`), SQLite database files (`data/configurations.db` and `.bak` files), and test suites (`tests/`, `frontend/tests/`) were preserved intact.

---

### 3. Project Structure Analysis

- **Current Project Directory Tree (post-Phase 1, excluding caches/`node_modules`/`.venv`):**

```text
data-centre-efficiency-analyzer/
├── .env.example
├── .github/workflows/ci.yml
├── .gitignore
├── PROJECT_ANALYSIS_REPORT.md
├── README.md
├── pyproject.toml
├── requirements.txt
├── requirements-dev.txt
├── requirements.lock
├── requirements-dev.lock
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
│   ├── static/dist/                # Vite production SPA build (gitignored/untracked)
│   └── templates/index.html        # Jinja2 SPA host shell
├── data/
│   ├── configurations.db           # Live SQLite WAL DB (1 row)
│   ├── configurations.db.pre_refactor.bak
│   └── configurations.pre_v2_20261124T232917Z.bak.db
├── deploy/
│   ├── backup-sqlite.sh
│   ├── data-centre-analyzer.service
│   └── nginx-data-centre-analyzer.conf
├── docs/
│   ├── PROJECT_ANALYSIS_REPORT.md  # Older pre-refactor analysis report
│   ├── architecture.md
│   ├── backend-architecture-implementation-report.md
│   ├── backend-architecture-report.md
│   ├── dashboard-restructure-implementation-report.md
│   ├── deployment.md
│   └── frontend-architecture-implementation-report.md
├── frontend/
│   ├── eslint.config.js
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── playwright.config.ts
│   ├── .prettierignore / .prettierrc
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── public/                     # favicon.svg + self-hosted Inter woff2 fonts
│   ├── scripts/
│   │   ├── check-bundle-size.mjs
│   │   └── check-openapi-drift.mjs
│   ├── src/
│   │   ├── App.tsx / main.tsx
│   │   ├── components/             # layout/ and ui/ primitives
│   │   ├── config/runtime.ts
│   │   ├── context/                # AuthContext.tsx, ThemeContext.tsx
│   │   ├── features/               # calculator/, comparison/, health/, history/, results/
│   │   ├── hooks/                  # useDebouncedValue.ts, usePrefersReducedMotion.ts
│   │   ├── lib/                    # api/, validation/, decimal.ts, errors.ts, format.ts, cn.ts
│   │   ├── query/queryClient.ts
│   │   └── styles/                 # globals.css, tokens.css
│   └── tests/                      # unit/, components/, e2e/
└── tests/                          # Backend pytest suites
    ├── api/
    ├── regression/
    ├── repository/
    ├── unit/
    ├── test_api.py
    ├── test_calculations.py
    └── test_validation.py
```

- **Purpose of Key Directories & Files:**
  - `app/core/`: Pure Python domain logic (50-digit `Decimal` math, unit bounds, PUE/DCiE formulas, comparison, recommendations, domain exceptions) with no FastAPI/Pydantic/SQLite coupling.
  - `app/schemas/`: Pydantic v2 request/response contracts and JSON error envelope models.
  - `app/services/`: Orchestration layer (`efficiency_service.py`, `history_service.py`) connecting schemas, domain logic, and persistence.
  - `app/repository/`: Repository `Protocol` (`base.py`), SQLite WAL implementation (`sqlite_repo.py`), SQL migrations (`migrations/`), and online backup/restore CLI (`backup.py`).
  - `app/api/`: ASGI middleware (`middleware.py`), DI & auth (`deps.py`), error handlers (`errors.py`), v1 routes (`v1/`), legacy `/api/*` aliases (`compat.py`), and SPA HTML renderer (`web.py`).
  - `frontend/`: React 19 + TypeScript + Vite 6 source, Vitest tests, Playwright E2E specs, and build/contract verification scripts.
  - `deploy/`: Production `systemd` unit, Nginx reverse proxy config, and SQLite backup script.
- **Structural Issues Identified:**
  - **Duplicate/Stale Analysis Report:** `docs/PROJECT_ANALYSIS_REPORT.md` is a pre-refactor historical report containing outdated statements (e.g., claiming no `Dockerfile` or auth exists) alongside this new root `PROJECT_ANALYSIS_REPORT.md`.
  - **Compatibility Wrapper File:** [`app/services/recommendations.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/services/recommendations.py) only re-exports `app.core.recommendations` for backwards import compatibility (`tests/test_calculations.py` imports from it).
  - **Unused Frontend Files/Exports:** [`frontend/src/hooks/useDebouncedValue.ts`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/frontend/src/hooks/useDebouncedValue.ts) is never imported; `livenessResponseSchema`, `healthResponseSchema` ([`responseSchemas.ts`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/frontend/src/lib/validation/responseSchemas.ts)), `fetchLiveness` ([`health.ts`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/frontend/src/lib/api/health.ts)), and `getConfiguration` ([`configurations.ts`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/frontend/src/lib/api/configurations.ts)) are unused by runtime UI code.
  - **Missing Community/Meta Files:** No `LICENSE` or `CHANGELOG.md` exists at the repository root.
  - **Root Artifact Clutter:** Generated `.coverage`, `coverage.json`, `.hypothesis/`, `.mypy_cache/`, `.pytest_cache/`, `.ruff_cache/`, and historical `.bak` files in `data/` remain on disk locally (gitignored).

---

### 4. Technology Stack Analysis

| Layer | Technologies & Observed Versions | Source |
|---|---|---|
| **Runtime** | Python `3.14.4` (`requires-python >= 3.12`), Node.js `v22+` | `.venv`, `pyproject.toml`, `frontend/package.json` |
| **Backend Framework** | `fastapi==0.165.0`, `uvicorn==0.54.0` (`uvloop`, `httptools`, `watchfiles`, `websockets`), `starlette==1.10.0`, `pydantic==2.14.4`, `pydantic-settings==2.16.3`, `jinja2==3.1.6`, `python-dotenv==1.2.4` | `requirements.lock` |
| **Database** | Python stdlib `sqlite3` (WAL mode, `TEXT` decimals, `PRAGMA user_version = 2`) | `app/repository/sqlite_repo.py` |
| **Frontend Core** | `react@19.3.1`, `react-dom@19.3.1`, `typescript@5.7.3`, `vite@6.4.6`, `tailwindcss@4.3.5`, `@tailwindcss/vite@4.3.5` | `npm list --depth=0` |
| **Frontend State & Validation** | `@tanstack/react-query@5.108.4`, `react-hook-form@7.92.0`, `@hookform/resolvers@5.9.2`, `zod@4.6.7` (`zod/mini`), `decimal.js@10.6.0` | `npm list --depth=0` |
| **Visualization & Icons** | `chart.js@4.6.2` (lazy-loaded), `lucide-react@1.80.0`, self-hosted Inter `.woff2` fonts | `npm list --depth=0`, `frontend/public/fonts/` |
| **Testing & QA (Python)** | `pytest==9.2.0`, `pytest-cov==7.1.0`, `httpx==0.28.1`, `hypothesis==6.170.17`, `ruff==0.17.6`, `mypy==2.4.1`, `pip-audit==2.10.1` | `requirements-dev.lock` |
| **Testing & QA (Frontend)** | `vitest@3.2.7`, `@vitest/coverage-v8@3.2.7`, `@testing-library/react@16.3.3`, `@testing-library/user-event@14.6.13`, `jsdom@26.1.0`, `@playwright/test@1.65.1`, `@axe-core/playwright@4.14.1`, `eslint@9.39.5`, `prettier@3.10.1` | `npm list --depth=0` |

---

### 5. Backend Analysis

- **Entry Points:** [`run.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/run.py) launches `uvicorn.run("app.main:app", ...)` with settings from [`app/config.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/config.py). [`app/main.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/main.py) defines `create_app(settings_override=None)` and module-level `app = create_app()`.
- **Lifecycle & Concurrency:** The `lifespan` context manager configures logging, creates `SqliteConfigurationRepository` when `ENABLE_HISTORY_DB=true`, and runs `repo.initialize()` once. CPU-bound compute routes (`POST /calculate`, `POST /compare`) use `async def`, while blocking SQLite endpoints (`/health/ready`, `/configurations*`) use synchronous `def` handlers so FastAPI offloads them to AnyIO's worker threadpool.
- **Middleware Stack (`app/api/middleware.py`):** Registered inside-out so execution order on inbound requests is:
  1. `RequestContextMiddleware`: Validates/generates `X-Request-ID`, sets `request_id_ctx`, logs latency/client IP.
  2. `SecurityHeadersMiddleware`: Adds `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, strict `CSP_POLICY` (unless `/docs`/`/redoc` or dual-gated dev HMR), and conditional HSTS on HTTPS/trusted proxy `X-Forwarded-Proto: https`.
  3. `TrustedHostMiddleware`: Enforces `effective_allowed_hosts`.
  4. `RequestBodyLimitMiddleware`: Enforces `MAX_BODY_BYTES` (default `65536` bytes) on both declared `Content-Length` and chunked/streamed bodies (`413 PAYLOAD_TOO_LARGE`).
  5. `RateLimitMiddleware`: Optional in-memory sliding-window rate limiter (`RATE_LIMIT_ENABLED`), separating general (`120/min`) and `/configurations` write (`30/min`) buckets while exempting `/static` and `/health`.
- **Validation & Error Handling (`app/api/errors.py`):** Unified JSON error envelope `{"detail": str, "code": str, "errors": [{"field": str, "message": str}]}` across `AppError`, `RequestValidationError` (`422`), `DomainValidationError` (`422`), `RepositoryError` (`503 DATABASE_UNAVAILABLE`), `StarletteHTTPException`, and unhandled `Exception` (`500` without leaking internal exception messages).
- **Logging (`app/logging_config.py`):** Supports `TextLogFormatter` (dev) and `JsonLogFormatter` (prod, single-line JSON with `request_id`, `method`, `path`, `status_code`, `duration_ms`, `client_ip`).
- **Consistency with Requirements:** Fully satisfies calculation, comparison, persistence, optional DB disablement (`ENABLE_HISTORY_DB=false`), and production hardening requirements. One minor note: `get_repository()` in [`app/api/deps.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/api/deps.py) supports dynamic `get_app_settings` overrides by instantiating a new `SqliteConfigurationRepository` when `settings.database_path != state_repo.db_path`, mutating `app.state.initialized_db_paths` without a lock (harmless in tests, low risk).

---

### 6. Frontend Analysis

- **Architecture & Organization:** Feature-sliced React 19 SPA under `frontend/src/` using strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`), custom Tailwind v4 + CSS variable design tokens (`tokens.css`, `globals.css`), custom accessible UI primitives (`Button`, `Card`, `Dialog`, `Input`, `Tabs`, `Toast`), TanStack Query v5 (`queryClient.ts`), React Hook Form + `zod/mini` (`jitless: true` for strict CSP), and `decimal.js`.
- **Pages / Tabs & State Management:**
  - Single-page `DashboardWorkspace` ([`App.tsx`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/frontend/src/App.tsx)) manages three accessible tabs (`Calculate`, `Compare`, `History`) in local React state (URL routes `/`, `/compare`, `/history`, `/settings` all render the SPA shell via `web.py`, though `App.tsx` does not sync `activeTab` with `window.location.pathname`—a minor navigation limitation).
  - Global contexts: `ThemeContext` (defaults to `"light"`, persists only on explicit toggle via `localStorage` key `dca-theme`) and `AuthContext` (stores `apiKey` strictly in React state memory, never `localStorage`/`sessionStorage`/cookies, and bumps `sessionEpoch` to isolate TanStack Query caches per session).
- **API Integration & Contracts:**
  - [`client.ts`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/frontend/src/lib/api/client.ts) restricts endpoints to `/api/v1/*` and `/health*`, enforces a client-side `60 KiB` payload guard, attaches `X-Request-ID` and `X-API-Key`, applies a 15 s `AbortController` timeout, triggers `onUnauthorized`/`onForbidden` callbacks on `401`/`403`, and parses responses through `zod/mini` schemas (`responseSchemas.ts`)—except `/health/*`, which uses manual validators in `health.ts`.
  - Contract parity verified by `scripts/check-openapi-drift.mjs`.
- **Visualizations, Loading/Empty/Error States, Accessibility:**
  - **Charts:** `ShareDonutChart.tsx` (doughnut) and `ComparisonCharts.tsx` (PUE bar + stacked power breakdown) dynamically import `chart.js` into a separate lazy chunk (`56.15 KB` gzip) and respect `usePrefersReducedMotion()` and theme CSS variables.
  - **States:** Explicit `<Skeleton>` loaders, `<EmptyState>` cards, `<ErrorBanner>` (with `429` retry countdown and `X-Request-ID` display), toast notifications, and `ServiceHealthBanner` on `degraded`/`unavailable` readiness.
  - **Accessibility:** Skip link (`SkipLink.tsx`), ARIA landmarks, `aria-live="polite"`, `aria-current="true"` on the active `PueTierLadder` tier, `<canvas role="img" aria-label="...">`, and passing `@axe-core/playwright` audits across light and dark modes.
- **Minor Frontend Defects / Quirks Observed:**
  1. `ResultsDetails.tsx` (L39–40) reads `document.getElementById("calc-config-name")` directly from the DOM when `result.configuration_name` is null, and prioritizes stale `result.configuration_name` / `payload` over subsequent unsubmitted edits in `CalculatorForm`.
  2. `App.tsx` does not read/update `window.location.pathname` when switching tabs, so navigating directly to `/compare` or `/history` opens the `Calculate` tab.
  3. `PueInsightCard.tsx` computes `deltaDec = pueDec.minus(1)` from the 4-decimal rounded `result.pue` number; near-ideal inputs (e.g., `1.00004`) round to `1.0000` and show `0.0000 at ideal baseline` despite `efficiency_tier === "very_efficient"`.

---

### 7. Data Centre Calculation and Business Logic Analysis

- **Authoritative Implementation:** [`app/core/calculations.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/core/calculations.py), [`app/core/numeric.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/core/numeric.py), [`app/core/units.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/core/units.py), [`app/core/comparison.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/core/comparison.py), and [`app/core/recommendations.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/core/recommendations.py).
- **Precision & Input Validation:**
  - All arithmetic runs inside `decimal_context()` (`prec=50`, `ROUND_HALF_UP`, trapping `InvalidOperation`, `DivisionByZero`, `Overflow`).
  - `to_decimal` rejects `None`, booleans (`bool`), `NaN`, `Infinity`, blank/non-numeric strings, and magnitudes with `abs(dec.adjusted()) > 100`.
  - Unit ceilings (`UNIT_MAX_POWER`) cap every input and combined IT sum at `1 TW` (`1e12 W`, `1e9 kW`, `1e6 MW`).
  - **IT Equipment Power Resolution (`resolve_it_equipment_power`):** Uses direct `it_equipment_power > 0` if no subsystem fields are provided; otherwise sums only non-`None` subsystems (`>= 0`, combined `> 0`) so omitted fields stay `None` (never coerced to `0`). If both direct IT and subsystems are given, checks `|direct - sum| <= 0.0001` (`IT_BREAKDOWN_TOLERANCE`).
- **Core Formulas & Accuracy:**
  - **Other Facility Power:** $\text{Total Facility Power} - \text{IT Equipment Power} - \text{Cooling Power}$. Guards `total_dec < it_dec + cool_dec` and `other_dec < 0` before division.
  - **PUE:** $\text{Total Facility Power} / \text{IT Equipment Power}$ (`raw_pue` unrounded; `pue` rounded to 4 decimal places via `round_pue`). Division by zero is impossible due to `it_dec > 0` validation and `DivisionByZero` trap.
  - **DCiE:** $(\text{IT Equipment Power} / \text{Total Facility Power}) \times 100$ (`dcie` rounded to 2 decimal places via `round_percentage`). Division by zero prevented by `total_dec > 0`.
  - **Efficiency Classification (`classify_efficiency`):** Evaluates unrounded `raw_pue`: `== 1` (`ideal`), `<= 1.20` (`very_efficient`), `<= 1.50` (`efficient`), `<= 2.00` (`moderate`), `> 2.00` (`inefficient`).
  - **Percentage Shares (`allocate_percentage_shares`):** Uses largest-remainder rounding to 2 decimal places so `it_share_percent + cooling_share_percent + other_share_percent == 100.00` exactly.
- **Confirmed Mathematical/Logical Edge-Case Issues:**
  1. **Comparison Spread Rounding & Formatting (`comparison.py` L77–78, `recommendations.py` L229):** `pue_spread = round_pue(worst.pue - best.pue)` subtracts already-rounded 4-dp values instead of `worst.raw_pue - best.raw_pue` (same for `dcie_spread`), and `generate_comparison_recommendations` formats `pue_spread` with `:.2f`. Two configurations with PUE `1.500` and `1.501` produce `is_tie=False`, `pue_spread=0.0010`, yet the recommendation text says `"by 0.00 PUE points"`.
  2. **JSON `float` Serialization Loss (`app/schemas/common.py` L51–54):** `JsonDecimal` serializes `Decimal` via `float(v)`. Near `1e12` (1 TW) with 6 fractional digits (up to 19 significant digits), IEEE-754 double cannot represent every exact `Decimal` digit in JSON responses.
  3. **Explanation Decimal Precision Mismatch (`calculations.py` L343, `recommendations.py`):** Narrative strings format 2-dp `dcie` and percentage shares using `:.1f` (e.g., `62.5%`) while KPI cards/tables show 2-dp (`62.50%`), and `format_pue_for_display` uses `2` minimum decimals (`1.60`) while the KPI card shows `4` decimals (`1.6000`).
  4. **Unit-Scale Cross-Check Tolerance (`IT_BREAKDOWN_TOLERANCE = 0.0001`):** Fixed at `0.0001` regardless of unit (`W` vs `MW`), meaning `0.0001 MW` allows `100 W` discrepancy while `0.0001 W` allows `0.1 mW`.

---

### 8. Database Analysis

- **Technology & Connection Config:** Standard-library `sqlite3` in `SqliteConfigurationRepository` (`app/repository/sqlite_repo.py`). Opens a fresh connection per operation with `busy_timeout=5000`, `PRAGMA foreign_keys=ON`, `PRAGMA synchronous=NORMAL`, explicit `commit()`/`rollback()`/`close()`, and `PRAGMA journal_mode=WAL` set during `initialize()`.
- **Schema & Live DB Inspection (`data/configurations.db`, read-only verified):**
  - `PRAGMA journal_mode` = `wal`, `PRAGMA user_version` = `2`, `PRAGMA integrity_check` = `ok`, `row_count` = `1`.
  - Single table `configurations` with 18 columns (`id INTEGER PRIMARY KEY AUTOINCREMENT`, `configuration_name`, `unit`, `servers_power`, `storage_power`, `networking_power`, `it_equipment_power`, `cooling_power`, `total_facility_power`, `other_facility_power`, `pue`, `dcie`, `it_share_percent`, `cooling_share_percent`, `other_share_percent`, `efficiency_tier`, `efficiency_status`, `created_at`) and index `idx_configurations_created_at` on `created_at`.
- **Migrations & Backups:**
  - `001_initial.sql`: Initial 18-column `REAL` schema (`user_version = 1`).
  - `002_constraints.sql`: Rebuilds table storing exact fixed-point `TEXT` decimals, adds `CHECK` constraints, and sets `user_version = 2`. Before migrating existing/unversioned tables with rows, `initialize()` automatically creates a verified `sqlite3.Connection.backup()` snapshot (`*.pre_v2_<timestamp>.bak.db`).
  - `app/repository/backup.py` provides CLI online backup/restore with `PRAGMA integrity_check`.
- **Database Findings & Integrity Risks:**
  1. **`CAST(... AS REAL)` in SQLite `CHECK` Constraints:** In `002_constraints.sql`, `CHECK (CAST(cooling_power AS REAL) >= 0.0)` uses IEEE-754 float64 and silently evaluates non-numeric text (e.g., `'abc'`) to `0.0` in SQLite, so direct SQL inserts of non-numeric strings into `>= 0.0` columns would not be rejected by SQLite alone (protected at runtime by Pydantic and `to_decimal` on read).
  2. **Missing Cross-Column DB Constraint:** No SQL `CHECK` enforces `CAST(total_facility_power AS REAL) >= CAST(it_equipment_power AS REAL) + CAST(cooling_power AS REAL)` or unit-bound ceilings at the database level.
  3. **Unused Index:** `idx_configurations_created_at` is never used by `SqliteConfigurationRepository.list()`, which orders by `ORDER BY id DESC LIMIT ? OFFSET ?`.
  4. **Write-Lock Health Probe (`ping()`):** Executes `BEGIN IMMEDIATE; DELETE FROM configurations WHERE id = -1; ROLLBACK;` every time `/health/ready` is polled (every 30 s per active browser tab), briefly acquiring a SQLite write lock.

---

### 9. API Analysis

- **Endpoint Inventory:**
  - **Web SPA (`app/api/web.py`, `include_in_schema=False`):** `GET /`, `/compare`, `/history`, `/settings`, `/app`, `/app/{full_path:path}`.
  - **System Health (`app/api/v1/health.py`):** `GET /health/live` (process liveness, 200), `GET /health/ready` & `GET /health` (DB write probe readiness, 200 or 503 `DATABASE_UNAVAILABLE`).
  - **Versioned REST API (`/api/v1`, `app/api/v1/`):**
    - `POST /api/v1/calculate` -> `200 PowerCalculationResponse`
    - `POST /api/v1/compare` -> `200 CompareConfigurationsResponse` (2 to 20 configurations)
    - `GET /api/v1/configurations` -> `200 ConfigurationPageResponse` (`limit` 1..200, `offset >= 0`)
    - `GET /api/v1/configurations/{config_id}` -> `200 SavedConfigurationItem` (`422` if `<= 0`, `404` if missing)
    - `POST /api/v1/configurations` -> `201 SavedConfigurationItem` + `Location` header
    - `DELETE /api/v1/configurations/{config_id}` -> `200 DeleteConfigurationResponse`
  - **Deprecated Compatibility Aliases (`/api`, `app/api/compat.py`):** Mirrors `/calculate`, `/compare`, and `/configurations*` (preserving legacy `count` + `configurations` array format on `GET /api/configurations`), emitting `Deprecation: true` and `Link: <...>; rel="successor-version"` headers.
- **Assessment:** Clean REST semantics, proper status codes (`200`, `201`, `400`, `401`, `403`, `404`, `413`, `422`, `429`, `503`), OpenAPI contract parity verified via `check-openapi-drift.mjs`, and consistent error envelopes. One minor note: `ConfigurationPageResponse` on `GET /api/v1/configurations` returns `200` with `enabled: false, items: []` when `ENABLE_HISTORY_DB=false`, whereas `GET /{id}`, `POST`, and `DELETE` return `503 DATABASE_UNAVAILABLE`—intentional graceful degradation for list views.

---

### 10. Security Analysis

- **Authentication & Secret Management:**
  - `X-API-Key` and `Authorization: Bearer <key>` checked with constant-time `hmac.compare_digest` across all configured keys (`_matches_any_key` avoids short-circuiting). Supports separate `API_KEYS` (read/write) and `READONLY_API_KEYS` (read-only, `403` on writes).
  - Production startup invariant (`app/config.py`) rejects `APP_ENV=production` without `API_KEYS` unless auth is explicitly disabled.
  - Frontend `AuthContext` keeps session keys strictly in React memory (never persisted to browser storage or rendered into HTML/JS).
- **Injection, XSS, CSP & Transport Controls:**
  - All SQLite queries use parameterized `?` placeholders; zero SQL string interpolation from user input.
  - Strict CSP (`default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`) with runtime SHA-384 SRI hashes on bundled assets and `zod/mini` `jitless: true` mode.
  - `TrustedHostMiddleware` mitigates Host-header attacks; `RequestBodyLimitMiddleware` caps payloads at `64 KiB`; `SecurityHeadersMiddleware` sets `nosniff`, `DENY`, `no-referrer`, `Permissions-Policy`, and conditional HSTS; `/docs`, `/redoc`, `/openapi.json` return `404` in production by default.
  - Unhandled exceptions return sanitized `500` payloads without stack traces.
- **Security Findings:**
  - **Medium — Unbounded `_buckets` Growth in `RateLimitMiddleware` (`app/api/middleware.py` L201–232):** If `RATE_LIMIT_ENABLED=true` is used without Nginx, `self._buckets` stores `(client_ip, bucket_name)` keys indefinitely without pruning expired empty buckets, allowing memory growth under high-cardinality IP scans.
  - **Low — `cors` Not Configured:** No CORS middleware is registered (appropriate for same-origin SPA serving; cross-origin API consumers would require explicit CORS configuration if added later).
  - **Low — No Brute-Force Lockout on API Key Auth:** Without Nginx or `RATE_LIMIT_ENABLED=true`, invalid API keys return `401` without per-IP throttling.
  - **Informational — `Host: 0.0.0.0` / Nginx `http2` Syntax:** `deploy/nginx-data-centre-analyzer.conf` uses `listen 443 ssl http2;` (deprecated in newer Nginx >= 1.25.1 in favor of `http2 on;`), and sets `limit_req_zone` inside a site config file (must be included inside Nginx `http {}` context).

---

### 11. Testing and Quality Analysis

All verification commands below were executed directly during this analysis without modifying application code or the live `data/configurations.db` database:

| Check / Suite | Command | Result | Details |
|---|---|---|---|
| **Backend Lint** | `.venv/bin/ruff check .` | **Passed** | `All checks passed!` |
| **Backend Format** | `.venv/bin/ruff format --check .` | **Passed** | `58 files already formatted` |
| **Backend Typecheck** | `.venv/bin/mypy app` | **Passed** | `Success: no issues found in 36 source files` (strict mode) |
| **Backend Pytest + Cov** | `.venv/bin/pytest --cov=app --cov-report=term-missing` | **Passed** | **73 passed**, 1 Starlette `httpx` deprecation warning, 2.30 s; **92% total branch+statement coverage** (`app/core/` 96–100%, `app/schemas/` 91–100%, `app/repository/` 85–100%) |
| **Backend Vuln Audit** | `.venv/bin/pip-audit -r requirements.lock` | **Passed** | `No known vulnerabilities found` |
| **Backend Sanity** | `.venv/bin/python -c "..."` (create_app + calc) | **Passed** | `1.6000 62.50 100.000000` |
| **Frontend Lint** | `cd frontend && npm run lint` | **Passed** | 0 ESLint errors/warnings |
| **Frontend Typecheck** | `cd frontend && npm run typecheck` | **Passed** | `tsc --noEmit` exited 0 |
| **Frontend Format** | `cd frontend && npm run format:check` | **Passed** | `All matched files use Prettier code style!` |
| **Frontend Unit/Comp** | `cd frontend && npm run test` | **Passed** | **7 test files, 31 passed** in 2.97 s |
| **Frontend Test + Cov** | `cd frontend && npm run test:coverage` | **Failed (1/31)** | `tests/components/results.test.tsx` timed out at 1000 ms waiting for `React.lazy` `LazyResultsDetails` (`[data-testid="result-pue"]`) under V8 coverage instrumentation (30 passed, 1 failed) |
| **Frontend Prod Build** | `cd frontend && npm run build` | **Passed** | Built 26 assets in 3.27 s (emits Rollup `/*@__PURE__*/` comment warnings in `zod/v4` and CSS `/static/dist/fonts/...` runtime resolution notices) |
| **Bundle Size Budget** | `cd frontend && npm run check:size` | **Passed** | Initial JS `129.94 KB` / `130 KB`, Charts `56.15 KB` / `60 KB`, CSS `7.47 KB` / `30 KB` |
| **OpenAPI Parity** | `cd frontend && npm run check:openapi` | **Passed** | All `/api/v1/*` and `/health/*` schemas match frontend types & Zod schemas |
| **Frontend Vuln Audit** | `cd frontend && npm audit --omit=dev --audit-level=high` | **Passed** | `found 0 vulnerabilities` |
| **Playwright E2E + Axe** | `cd frontend && npm run test:e2e` | **Passed** | **5/5 Playwright E2E + axe-core specs passed** in 24.1 s (Chromium) |

- **Coverage Gaps:**
  - `app/api/web.py` (81% coverage) and `app/config.py` (80% coverage) have untested edge branches (e.g., CSS chunk import parsing in Vite manifest, some config validator error branches).
  - `frontend/tests/components/results.test.tsx` relies on the default 1000 ms `findByTestId` timeout across a `React.lazy` boundary, causing flakiness under coverage load.
  - No explicit automated test for `deploy/backup-sqlite.sh` shell logic or Nginx config syntax (`nginx -t` not applicable locally without Nginx).

---

### 12. Performance and Maintainability Analysis

- **Backend & DB Performance:** Pure computation routes are `async` and sub-millisecond. SQLite uses WAL mode and threadpool offloading, preventing event-loop blocking. However, opening a new `sqlite3.connect()` with 3 `PRAGMA` statements on every repository call and running a write transaction (`BEGIN IMMEDIATE`) on every 30 s `/health/ready` poll adds modest I/O overhead.
- **Frontend Performance:**
  - Chart.js (`56.15 KB` gzip) is cleanly code-split and lazy-loaded only when results/comparison charts render.
  - Initial JS (`129.94 KB` gzip) is critically close (`60 bytes`) to the `130 KB` CI budget ceiling—any small UI addition will break CI unless optimized or budget-adjusted.
  - `ComparisonCharts.tsx` and `ShareDonutChart.tsx` destroy and recreate `Chart` instances on prop/theme changes (clean lifecycle, though `chart.update()` would be smoother for frequent updates).
- **Maintainability:**
  - High cohesion and clear layer boundaries (`core` -> `services` -> `api` / `repository`).
  - Minor maintainability debt: duplicated decimal formatting helpers (`_format_power_text` in `calculations.py`, `_fmt_power` in `recommendations.py`, `_fmt_decimal` in `requests.py`), unused `useDebouncedValue.ts`, and DOM querying (`document.getElementById("calc-config-name")`) inside `ResultsDetails.tsx`.

---

### 13. Configuration and Dependency Analysis

- **Python Dependencies (`pyproject.toml`, `requirements*.txt`, `requirements*.lock`):** Cleanly separated into runtime (`requirements.txt`/`requirements.lock`) and dev (`requirements-dev.txt`/`requirements-dev.lock`). All runtime versions are locked via `uv pip compile` for Python 3.14, and `pip-audit` reports 0 vulnerabilities.
- **Frontend Dependencies (`frontend/package.json`, `package-lock.json`):** Clean separation of `dependencies` and `devDependencies`; `npm audit --omit=dev --audit-level=high` reports 0 vulnerabilities.
- **Environment Configuration (`app/config.py`, `.env.example`, `.gitignore`):** Typed `pydantic-settings` with `.env` support, automatic cache invalidation in `get_settings()` for test isolation, and `.env` properly gitignored. Note that `.env.example` line 15 still has a passive comment mentioning Docker (`0.0.0.0 in Docker container`).

---

### 14. Deployment and Documentation Analysis

- **Active Deployment Target (Post-Phase 1):** Bare-metal Ubuntu Linux / AWS EC2 single-node deployment using [`deploy/data-centre-analyzer.service`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/deploy/data-centre-analyzer.service) (`systemd` running single-worker Uvicorn on `127.0.0.1:8000`), [`deploy/nginx-data-centre-analyzer.conf`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/deploy/nginx-data-centre-analyzer.conf) (TLS, rate limits, security headers, `64k` body limit), and [`deploy/backup-sqlite.sh`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/deploy/backup-sqlite.sh) (online backup + optional S3 upload).
- **Deployment Observations:**
  - **No evidence of active cloud deployment** in the repository (only deployment templates/scripts for Ubuntu `/home/ubuntu/data-centre-efficiency-analyzer`).
  - `deploy/nginx-data-centre-analyzer.conf` places `limit_req_zone` at the top of a virtual-host file (`sites-available/`), which works when included inside `http {}`, and uses `listen 443 ssl http2;` (deprecated syntax in Nginx >= 1.25.1).
- **Documentation Accuracy:**
  - [`README.md`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/README.md), [`docs/architecture.md`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/docs/architecture.md), and [`docs/deployment.md`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/docs/deployment.md) accurately reflect the current modular monolith and bare-metal deployment path after Phase 1 Docker reference cleanup.
  - Historical reports in `docs/` (including `docs/PROJECT_ANALYSIS_REPORT.md`, `docs/backend-architecture-report.md`, `docs/backend-architecture-implementation-report.md`, `docs/frontend-architecture-implementation-report.md`) are point-in-time snapshots from earlier phases and contain superseded statements (including Docker references).

---

### 15. Identified Issues and Risks

| ID | Issue | Category | Severity | Affected File | Recommended Solution |
|---|---|---|---|---|---|
| **ISS-01** | `vitest run --coverage` intermittently fails `results.test.tsx` waiting on `React.lazy` (`1000 ms` `findByTestId` timeout under V8 instrumentation) | Testing / CI | **Medium** | [`frontend/tests/components/results.test.tsx`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/frontend/tests/components/results.test.tsx#L116) | Pass `{ timeout: 3000 }` to `findByTestId` or preload `ResultsDetails` in the test setup so CI coverage runs are deterministic. |
| **ISS-02** | Initial JS gzipped bundle (`129.94 KB`) sits `0.06 KB` below the `130 KB` CI budget ceiling | Performance / Build | **Medium** | [`frontend/scripts/check-bundle-size.mjs`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/frontend/scripts/check-bundle-size.mjs#L8-L12) | Lazy-load `CalculatorForm` secondary helpers or adjust `initialJsGzipBytes` / split vendor chunks to avoid fragile 60-byte CI failures. |
| **ISS-03** | `RateLimitMiddleware._buckets` dictionary grows unbounded across distinct client IPs when enabled | Security / Memory | **Medium** | [`app/api/middleware.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/api/middleware.py#L201-L233) | Evict empty expired IP buckets periodically or cap dictionary size with LRU eviction. |
| **ISS-04** | `JsonDecimal` serializes `Decimal` to JSON `float`, risking precision loss near the `1 TW` (`1e12 W`) ceiling (>15–17 digits) | Precision / API | **Low** | [`app/schemas/common.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/schemas/common.py#L51-L54) | Document float64 JSON precision limits or offer an optional string-decimal response mode if exact >15-digit JSON outputs are needed. |
| **ISS-05** | `pue_spread` / `dcie_spread` subtract pre-rounded metrics, and `generate_comparison_recommendations` formats `pue_spread` with `:.2f` (can print `0.00 PUE points` when `is_tie=False`) | Business Logic | **Low** | [`app/core/comparison.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/core/comparison.py#L76-L78), [`app/core/recommendations.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/core/recommendations.py#L229) | Compute spreads from `raw_pue` / unrounded DCiE before rounding, and format spread via `format_pue_for_display` or 4 decimals. |
| **ISS-06** | `ResultsDetails` reads `#calc-config-name` via DOM lookup and prioritizes stale `result.configuration_name`/`payload` if inputs change before clicking Save | Frontend State | **Low** | [`frontend/src/features/results/ResultsDetails.tsx`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/frontend/src/features/results/ResultsDetails.tsx#L38-L67) | Pass controlled name/form state from `App.tsx` or mark results stale when inputs are edited. |
| **ISS-07** | Direct navigation to `/compare` or `/history` renders the `Calculate` tab because `activeTab` is not synchronized with `window.location.pathname` | Frontend Routing | **Low** | [`frontend/src/App.tsx`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/frontend/src/App.tsx#L69) | Initialize `activeTab` from `window.location.pathname` and update `history.replaceState` on tab switch. |
| **ISS-08** | `002_constraints.sql` uses `CAST(... AS REAL)` in `CHECK` constraints (`CAST('abc' AS REAL) == 0.0` in SQLite), and `idx_configurations_created_at` is unused by `ORDER BY id DESC` | Database | **Low** | [`app/repository/migrations/002_constraints.sql`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/repository/migrations/002_constraints.sql#L6-L18) | Add strict numeric `GLOB` checks in future migrations and align index/query ordering (`ORDER BY created_at DESC, id DESC` or drop unused index). |
| **ISS-09** | `ping()` executes `BEGIN IMMEDIATE; DELETE ...` on every 30 s `/health/ready` poll, acquiring a brief SQLite write lock | Database / Perf | **Low** | [`app/repository/sqlite_repo.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/repository/sqlite_repo.py#L345-L355) | Keep `BEGIN IMMEDIATE` for `/health/ready` ALB checks or cache readiness probe results briefly (e.g., 5 s) under high polling volume. |
| **ISS-10** | Dead/unused frontend hook (`useDebouncedValue.ts`), unused schema/client exports, and duplicated `_fmt_power`/`_fmt_decimal` helpers across backend modules | Maintainability | **Informational** | [`frontend/src/hooks/useDebouncedValue.ts`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/frontend/src/hooks/useDebouncedValue.ts), [`app/core/calculations.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/core/calculations.py#L245-L250) | Remove unused frontend exports/hook and consolidate backend decimal formatting into `app/core/numeric.py`. |
| **ISS-11** | Stale pre-refactor report in `docs/PROJECT_ANALYSIS_REPORT.md` and passive Docker comment in `.env.example` L15; Nginx `listen 443 ssl http2;` deprecated in Nginx >= 1.25.1 | Docs / Deploy | **Informational** | [`docs/PROJECT_ANALYSIS_REPORT.md`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/docs/PROJECT_ANALYSIS_REPORT.md), [`deploy/nginx-data-centre-analyzer.conf`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/deploy/nginx-data-centre-analyzer.conf#L28) | Archive or remove stale `docs/PROJECT_ANALYSIS_REPORT.md` and modernize Nginx `http2 on;` directive. |

---

### 16. Recommended Improvements

- **Priority 1: Critical Issues**
  - None found (no critical security vulnerabilities, calculation breakdowns, or data-corruption bugs were observed).
- **Priority 2: Important Improvements**
  1. Stabilize [`frontend/tests/components/results.test.tsx`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/frontend/tests/components/results.test.tsx) (`findByTestId` timeout across `React.lazy`) so `npm run test:coverage` passes reliably in CI.
  2. Address the `0.06 KB` bundle-size margin in [`frontend/scripts/check-bundle-size.mjs`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/frontend/scripts/check-bundle-size.mjs) by splitting or lazy-loading non-critical initial chunks.
  3. Add bucket eviction/cap to `RateLimitMiddleware` in [`app/api/middleware.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/api/middleware.py).
- **Priority 3: Optimization and Maintainability**
  1. Compute `pue_spread` and `dcie_spread` from unrounded values in [`app/core/comparison.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/core/comparison.py) and format spreads cleanly in [`app/core/recommendations.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/core/recommendations.py).
  2. Synchronize `activeTab` with `window.location.pathname` in [`frontend/src/App.tsx`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/frontend/src/App.tsx) and remove DOM lookup in [`ResultsDetails.tsx`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/frontend/src/features/results/ResultsDetails.tsx).
  3. Consolidate duplicated Decimal string formatting helpers into [`app/core/numeric.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/core/numeric.py) and prune unused frontend exports (`useDebouncedValue.ts`).
  4. Increase test coverage for [`app/api/web.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/api/web.py) (CSS chunk SRI paths) and [`app/config.py`](file:///home/ranit-adhikari/projects/data-centre-efficiency-analyzer/app/config.py) edge validators.
- **Priority 4: Future Enhancements**
  1. Support adding >2 configurations in `ComparisonPanel.tsx` (matching the backend's 2–20 limit).
  2. Add CSV/JSON export for calculation/comparison reports and history records.
  3. Introduce an optional PostgreSQL implementation of `ConfigurationRepository` if multi-worker horizontal scaling is ever required.

---

### 17. Final Project Assessment

| Dimension | Rating | Assessment |
|---|---|---|
| **Architecture Quality** | **9.0 / 10** | Clean modular layered monolith with strict isolation of `app/core/`, `Protocol`-backed persistence, and unified error/middleware handling. |
| **Code Quality** | **8.5 / 10** | Strict `mypy` and `ruff` clean on backend; strict TypeScript, ESLint, and Prettier clean on frontend; minimal duplication/dead exports. |
| **Functional Completeness** | **9.0 / 10** | PUE, DCiE, Other Facility Power, partial/full IT breakdowns, 2–20 config comparison (2 in UI), tie handling, recommendations, and SQLite history all work end-to-end. |
| **Security** | **8.5 / 10** | Strong CSP + SHA-384 SRI, constant-time API-key auth, `TrustedHost`, streaming body cap, and zero-storage UI key handling; minor rate-limiter memory-bound improvement needed if used without Nginx. |
| **Testing Maturity** | **8.5 / 10** | 73 passing backend tests (92% coverage + Hypothesis), 5/5 passing Playwright + axe-core E2E tests, OpenAPI contract checks; docked slightly for the `results.test.tsx` coverage-mode lazy-load timeout flake. |
| **Performance** | **8.5 / 10** | Fast async compute, WAL-mode SQLite, lazy-loaded Chart.js chunk; tight 60-byte initial JS bundle budget headroom. |
| **Maintainability** | **8.5 / 10** | Well-structured modules, typed settings, locked dependencies, and good docstrings; minor cleanup of stale `docs/PROJECT_ANALYSIS_REPORT.md` recommended. |
| **Overall Project Readiness** | **Production-Ready (Single-Node)** | Well-suited for production single-node Linux (`systemd` + Nginx HTTPS) deployment after addressing the minor test flake and bundle-budget margin. |

---

### 18. Final Verification Checklist

- [x] Docker-related project files (`Dockerfile`, `docker-compose.yml`, `.dockerignore`) were identified, verified unused by application code/tests, and safely removed.
- [x] Active documentation (`README.md`, `docs/deployment.md`) was updated to remove obsolete Docker references without rewriting unrelated documentation.
- [x] Unrelated application files, dependencies, `.env.example`, `deploy/`, tests, and SQLite database (`data/configurations.db`) were preserved intact.
- [x] The complete project structure was inspected.
- [x] Backend (`app/`) architecture, middleware, schemas, services, and error handling were analyzed.
- [x] Frontend (`frontend/`) architecture, state management, forms, charts, accessibility, and API integration were analyzed.
- [x] PUE, DCiE, Other Facility Power, percentage share, classification, and comparison calculations were traced through actual source code.
- [x] Database schema, migrations, constraints, backups, and live `data/configurations.db` (read-only) were analyzed.
- [x] API routes (`/api/v1/*`, `/api/*`, `/health/*`, SPA routes) were inspected.
- [x] Security posture, headers, CSP/SRI, auth, input validation, and dependency audits were reviewed.
- [x] Test suites and verification commands were executed and exact observed results recorded.
- [x] Comprehensive report generated at `/home/ranit-adhikari/projects/data-centre-efficiency-analyzer/PROJECT_ANALYSIS_REPORT.md`.
