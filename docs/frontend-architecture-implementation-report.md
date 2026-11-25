# Frontend Architecture Implementation Report

**Project:** Cloud-Based Data Centre Power Consumption and Efficiency Analyzer  
**Scope:** Complete replacement of the legacy frontend with a modern **React 19 + TypeScript (strict) + Vite 6 + Tailwind CSS v4 + TanStack Query v5 + Chart.js v4** Single Page Application integrated cleanly into the preserved FastAPI modular monolith.

---

## 1. Executive Summary

The legacy frontend implementation (`app/static/js/*`, `app/static/css/styles.css`, `app/static/assets/chart.umd.min.js`, the earlier Radix/Fontsource setup in `frontend/`, and the legacy Python Playwright script `tests/frontend/test_browser_e2e.py`) has been completely replaced by a single primary production frontend inside `frontend/` compiled into `app/static/dist/`. No dual frontend paths remain.

All existing FastAPI domain core modules (`app/core/`), Pydantic schemas (`app/schemas/`), application services (`app/services/`), SQLite repository/migrations (`app/repository/`), versioned `/api/v1/*` routers, compatibility aliases (`app/api/compat.py`), authentication guards (`app/api/deps.py`), error envelope handlers (`app/api/errors.py`), existing SQLite database (`data/configurations.db`), and environment setup were preserved intact.

---

## 2. Migration Safety & Pre-Migration Baseline

1. **Repository Backup:** Before modifying or deleting legacy frontend assets, a recoverable backup archive of the pre-migration frontend state was written outside the repository to `/home/ranit-adhikari/.gemini/antigravity/brain/a49eb9f7-4221-4b53-859b-c16c46533457/scratch/pre-migration-frontend-backup.tar.gz` (`661K`).
2. **Database & Secrets Safety:** Existing `data/configurations.db` (`PRAGMA user_version = 2`) was left untouched. No `.env` or secret-bearing file was overwritten, and no destructive git commands (`git reset --hard`, force pushes, or branch deletion) were executed.
3. **Baseline Results (Prior to Replacement):** `.venv/bin/ruff check .`, `.venv/bin/mypy app`, `.venv/bin/pip-audit -r requirements.lock`, and `.venv/bin/pytest -v` (`75 passed`) were recorded prior to modifying files.

---

## 3. Technology Stack & Dependency Architecture

| Category | Adopted Technology | Notes |
|---|---|---|
| Framework | React 19 (`^19.2.0`) | Strict concurrent SPA with lazy `React.lazy` tab/dialog/chart boundaries |
| Language | TypeScript (`~5.7.3`) | `strict: true` in `frontend/tsconfig.json` |
| Build Tool | Vite 6 (`^6.4.6`) | Outputs to `../app/static/dist` with `.vite/manifest.json` |
| CSS Framework | Tailwind CSS v4 (`^4.3.0`) | `@tailwindcss/vite`, design tokens via CSS custom properties, light/dark themes |
| Server State | TanStack Query v5 (`^5.108.0`) | Centralized keys, 4xx non-retry guard, 30s health polling |
| Forms & Validation | React Hook Form (`^7.71.0`) + Zod (`^4.6.0`) | Uses `zod/mini` with `config({ jitless: true })` (no `new Function` / `eval`) |
| Client Arithmetic | `decimal.js` (`^10.6.0`) | Precision 50, `ROUND_HALF_UP`, strict string parsing, no IEEE-754 intermediate math |
| Charts | Chart.js v4 (`^4.4.9`) | Isolated manual chunk (`charts`) lazy-loaded only when rendering charts |
| Unit / Component Testing | Vitest (`^3.2.7`) + React Testing Library (`^16.3.0`) | V8 coverage reporting + jsdom polyfills |
| E2E & Accessibility | Playwright (`^1.65.1`) + `@axe-core/playwright` (`^4.14.1`) | TypeScript E2E against isolated live Uvicorn + FastAPI servers |
| Lint & Formatting | ESLint 9 flat config + Prettier (`^3.10.1`) | Enforced across `src/`, `tests/`, `scripts/`, and root configs |
| Package Manager | `npm` + `package-lock.json` | Reproducible `npm ci` installations |

Removed heavy/obsolete frontend packages: all `@radix-ui/*` packages and `@fontsource-variable/*` packages; replaced with lightweight accessible custom Tailwind UI components (`frontend/src/components/ui/`) and self-hosted `inter-*.woff2` variable fonts (`frontend/public/fonts/`).

---

## 4. Target Directory Structure

```text
frontend/
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
├── eslint.config.js
├── .prettierrc
├── .prettierignore
├── playwright.config.ts
├── public/
│   ├── favicon.svg
│   └── fonts/
│       └── inter-*-wght-normal.woff2   (7 subset WOFF2 files)
├── scripts/
│   ├── check-bundle-size.mjs           (enforces gzip budgets)
│   └── check-openapi-drift.mjs         (verifies FastAPI schema <-> TS parity)
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── styles/
│   │   ├── tokens.css
│   │   └── globals.css
│   ├── config/
│   │   └── runtime.ts
│   ├── context/
│   │   ├── AuthContext.tsx
│   │   └── ThemeContext.tsx
│   ├── lib/
│   │   ├── cn.ts
│   │   ├── decimal.ts
│   │   ├── errors.ts
│   │   ├── format.ts
│   │   ├── api/
│   │   │   ├── client.ts
│   │   │   ├── types.ts
│   │   │   ├── calculate.ts
│   │   │   ├── compare.ts
│   │   │   ├── configurations.ts
│   │   │   └── health.ts
│   │   └── validation/
│   │       ├── schemas.ts
│   │       └── responseSchemas.ts
│   ├── query/
│   │   └── queryClient.ts
│   ├── features/
│   │   ├── calculator/
│   │   │   ├── CalculatorForm.tsx
│   │   │   └── useCalculate.ts
│   │   ├── results/
│   │   │   ├── ResultsPanel.tsx
│   │   │   ├── ResultsDetails.tsx
│   │   │   ├── PueGauge.tsx
│   │   │   ├── ShareDonut.tsx
│   │   │   ├── ShareDonutChart.tsx
│   │   │   ├── EfficiencyBadge.tsx
│   │   │   └── Recommendations.tsx
│   │   ├── comparison/
│   │   │   ├── ComparisonPanel.tsx
│   │   │   ├── ComparisonCharts.tsx
│   │   │   ├── DeltaChips.tsx
│   │   │   ├── TieBadge.tsx
│   │   │   └── useCompare.ts
│   │   ├── history/
│   │   │   ├── HistoryTable.tsx
│   │   │   ├── Pagination.tsx
│   │   │   ├── DeleteDialog.tsx
│   │   │   ├── AuthGate.tsx
│   │   │   └── useHistory.ts
│   │   └── health/
│   │       ├── HealthBadge.tsx
│   │       ├── ServiceHealthBanner.tsx
│   │       └── useReadiness.ts
│   ├── components/
│   │   ├── ui/
│   │   │   ├── Badge.tsx
│   │   │   ├── Button.tsx
│   │   │   ├── Card.tsx
│   │   │   ├── Dialog.tsx
│   │   │   ├── EmptyState.tsx
│   │   │   ├── ErrorBanner.tsx
│   │   │   ├── IconButton.tsx
│   │   │   ├── Input.tsx
│   │   │   ├── Skeleton.tsx
│   │   │   ├── Tabs.tsx
│   │   │   ├── Toast.tsx
│   │   │   ├── ToastViewport.tsx
│   │   │   └── UnitSelect.tsx
│   │   └── layout/
│   │       ├── AppShell.tsx
│   │       ├── Header.tsx
│   │       ├── ThemeToggle.tsx
│   │       └── SkipLink.tsx
│   └── hooks/
│       ├── useDebouncedValue.ts
│       └── usePrefersReducedMotion.ts
└── tests/
    ├── setup.ts
    ├── unit/
    │   ├── decimal.test.ts
    │   ├── format.test.ts
    │   └── errors.test.ts
    ├── components/
    │   ├── calculator.test.tsx
    │   ├── results.test.tsx
    │   ├── comparison.test.tsx
    │   └── history.test.tsx
    └── e2e/
        ├── helpers.ts
        ├── smoke.spec.ts
        ├── decimal-r15.spec.ts
        ├── comparison-tie.spec.ts
        ├── auth.spec.ts
        └── accessibility.spec.ts
```

---

## 5. Backend Integration, Manifest Resolution & CSP

1. **Manifest-Based Asset Resolution (`app/api/web.py`, `app/templates/index.html`):**
   - Vite outputs exclusively into `app/static/dist/` with `manifest: true` (`app/static/dist/.vite/manifest.json`) and no longer overwrites `app/templates/index.html`.
   - `_load_spa_assets()` resolves `index.html` entry JS, CSS assets, imported chunk CSS, and modulepreload assets dynamically, computing base64 SHA-384 Subresource Integrity hashes (`integrity="sha384-..."`) on each asset.
   - `app/templates/index.html` emits `<meta name="history-auth-required">` and `<meta name="docs-enabled">` alongside existing `body[data-*]` attributes (`data-base-path`, `data-docs-enabled`, `data-history-auth-required`) with `Cache-Control: no-store`.
2. **Strict Content Security Policy (`app/api/middleware.py`, `app/config.py`, `app/main.py`):**
   - Production CSP remains strict: `default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'`.
   - Zero inline `<script>` / `<style>` tags in rendered HTML, zero React `style={...}` props, self-hosted `/static/dist/fonts/inter-*.woff2` font files rewritten at Vite build time, and `config({ jitless: true })` for `zod/mini` so schema compilation never calls `new Function(...)`.
   - Added dual-condition dev HMR relaxation (`Settings.dev_hmr_csp_enabled` requiring **both** `APP_ENV == "development"` and `VITE_HMR_CSP=true`) wired into `SecurityHeadersMiddleware(allow_dev_hmr_csp=...)` so production ignores `VITE_HMR_CSP=true`.
3. **API Endpoints:** `frontend/src/lib/api/client.ts` enforces `/api/v1/*` and `/health*` prefixes (`assertAllowedEndpoint`) and never calls deprecated `/api/*` aliases.

---

## 6. Decimal Precision, UI/UX, and Security Features

- **Decimal Arithmetic & Validation (`decimal.ts`, `schemas.ts`):** Uses `Decimal.clone({ precision: 50, rounding: Decimal.ROUND_HALF_UP })` for client-side live `IT Equipment Power` and `Other Facility Power` previews, 1 TW unit ceiling checks (`W`, `kW`, `MW`), and R-15 string preservation (`"0.1"`, `"0.2"`, `"0.3"`). Optional blank breakdown inputs are omitted cleanly rather than coerced to `0`.
- **Server-Computed Results & Formatting (`format.ts`, `ResultsPanel.tsx`):** Displays backend-returned metrics verbatim formatted with `Intl.NumberFormat`: Power up to 6 decimals trimmed, PUE at 4 decimals, DCiE at 2 decimals, percentage shares at 2 decimals. `ResultsPanel` includes accessible custom SVG `PueGauge`, lazy-loaded `Chart.js` `ShareDonutChart`, `EfficiencyBadge` (5 tiers), and severity-styled `Recommendations`.
- **Comparison & Ties (`ComparisonPanel.tsx`, `TieBadge.tsx`, `DeltaChips.tsx`):** Enforces case-insensitive duplicate name rejection pre-submission, renders distinct PUE/DCiE/facility-power delta chips for winning comparisons, and displays explicit tie feedback (`TieBadge` + tie summary) without misleading A-vs-A comparison labels when `is_tie: true`.
- **D-4 Auth & History (`AuthContext.tsx`, `AuthGate.tsx`, `HistoryTable.tsx`):** Reads `<meta name="history-auth-required">` (plus `/health/ready` fallback). Session `X-API-Key` is stored strictly in volatile React memory—never written to `localStorage`, `sessionStorage`, cookies, URLs, or logs. Invalid keys (`401`) clear the session key and reopen `AuthDialog` with an explicit warning; read-only keys (`403`) display a Read-Only notice and disable mutations; failed `DELETE` requests (`503`) recover button state cleanly (`finally`) and display the correlated `X-Request-ID`.
- **Error Handling & Health (`ErrorBanner.tsx`, `ServiceHealthBanner.tsx`, `HealthBadge.tsx`):** Parses normalized `{ detail, code, errors, retryAfterSeconds, requestId }` envelopes, maps `422` field errors inline to form inputs, displays live countdown timers on `429` responses, and surfaces a persistent banner with retry and correlation ID on `503` degraded/unavailable probes.
- **Navigation, Layout & Theme:** Internal tab navigation (`Calculate`, `Compare`, `History`) without adding an unnecessary router library; `16px` card radius, light/dark theme toggle persisted in `localStorage` (`data-theme` attribute on `<html>`), `SkipLink`, focus-trapped `<dialog>` modals, and `prefers-reduced-motion` support.

---

## 7. Bundle Size Budgets & OpenAPI Contract Parity

Measured via `cd frontend && npm run build && npm run check:size && npm run check:openapi`:

| Check / Chunk | Measured Output | Budget / Threshold | Status |
|---|---|---|---|
| Initial Entry JS (`assets/index-CteGOFVM.js`) | `401.41 KB` raw / `129.95 KB` gzip | `<= 130 KB` gzip | PASS |
| Lazy Charts JS (`assets/charts-BiiFbIJq.js`) | `161.42 KB` raw / `56.15 KB` gzip | `<= 60 KB` gzip | PASS |
| Initial CSS (`assets/index-DBgMPKVc.css`) | `32.28 KB` raw / `6.96 KB` gzip | `<= 30 KB` gzip | PASS |
| OpenAPI Parity (`scripts/check-openapi-drift.mjs`) | `/api/v1/*` + `/health/*` parity | Exact schema match | PASS |

*(KiB units reported by `check-bundle-size.mjs`; Chart.js loads lazily on demand only when chart views mount.)*

---

## 8. Verification Results

### 8.1 Frontend Verification

| Check | Command | Observed Result |
|---|---|---|
| Formatting | `npm run format:check` | `All matched files use Prettier code style!` |
| Linting | `npm run lint` | Passed (`eslint .`, zero errors/warnings) |
| Type Checking | `npm run typecheck` | Passed (`tsc --noEmit`, strict mode) |
| Unit & Component Tests | `npm run test:coverage` | `7 test files passed`, `28 passed (28)` — V8 coverage: `81.82%` Stmts / `74.90%` Branch / `71.51%` Funcs / `81.82%` Lines |
| Playwright E2E + axe-core | `npm run test:e2e` | `5 passed (20.3s)` (`accessibility.spec.ts`, `auth.spec.ts`, `comparison-tie.spec.ts`, `decimal-r15.spec.ts`, `smoke.spec.ts`) — zero CSP violations, zero console/page errors, zero WCAG 2.2 AA violations (light & dark themes, `360x800` viewport) |
| Production Security Audit | `npm audit --omit=dev --audit-level=high` | `found 0 vulnerabilities` |

### 8.2 Backend Verification (Post-Migration)

| Check | Command | Observed Result |
|---|---|---|
| Format Check | `.venv/bin/ruff format --check .` | `57 files already formatted` |
| Lint Check | `.venv/bin/ruff check .` | `All checks passed!` |
| Static Type Check | `.venv/bin/mypy app` | `Success: no issues found in 36 source files` |
| Test Suite & Coverage | `.venv/bin/pytest --cov=app --cov-report=term-missing --cov-report=json:coverage.json` | `73 passed` (`app/core/` `98.63%`, `app/schemas/` `96.83%`, `app/api/` `93.38%`, `app/repository/` `92.59%`, total `92%`) |
| Dependency Audit | `.venv/bin/pip-audit -r requirements.lock` | `No known vulnerabilities found` |

---

## 9. Containerization, CI/CD & Verification Boundaries

- **Dockerfile:** Updated two-stage build (`node:22-alpine` stage compiling `frontend/` -> `app/static/dist/`, followed by `python:3.14-slim` runtime copying `app/` including `app/templates/index.html` and prebuilt `app/static/dist/` with zero Node.js in runtime, non-root `appuser`, `--workers 1`, `/app/data`, `/health/live`).
- **GitHub Actions (`.github/workflows/ci.yml`):** Configured three coordinated jobs: `frontend` (ESLint, strict `tsc`, Prettier check, Vitest coverage, Vite build, bundle size budget check, OpenAPI drift check, `npm audit`, `spa-dist` upload), `backend` (`ruff`, `mypy`, `pytest` with per-layer coverage gates, `pip-audit`), and `e2e` (Chromium Playwright TypeScript + `axe-core` suite against live FastAPI).
- **Local Verification Boundary:** `docker` CLI is not installed in the host environment; therefore container build/startup via `Dockerfile` and `docker compose` was updated and checked statically by inspection but not executed locally.
