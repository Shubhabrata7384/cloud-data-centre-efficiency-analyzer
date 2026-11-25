# Dashboard Restructure & Visual Refresh Implementation Report

**Project:** Cloud-Based Data Centre Power Consumption and Efficiency Analyzer  
**Scope:** Complete restructuring and visual refresh of the React 19 + TypeScript + Tailwind CSS v4 Single Page Application into a Light Operations Console, integrated cleanly with the preserved FastAPI Decimal-first modular monolith.

---

## 1. Executive Summary

The dashboard frontend has been restructured and redesigned into a cohesive **Light Operations Console** while preserving all existing backend modules, API endpoints (`/api/v1/*`, `/health/*`), Decimal precision guarantees (`decimal.js` precision 50, `ROUND_HALF_UP`), strict Content Security Policy (zero inline scripts, zero inline styles), volatile in-memory `X-API-Key` handling, and existing `Calculate` / `Compare` / `History` tab workflows.

Key architectural changes include:
- Defaulting first-visit rendering to **light mode** (`data-theme="light"`) without consulting `prefers-color-scheme: dark` and persisting theme choices to `localStorage` only upon explicit toggle interactions.
- Introducing the new rounded-square server-rack & ascending-bar **BrandMark** and **favicon.svg**.
- Compacting the sticky **Header** and elevating the segmented **TabBar** (`Calculate`, `Compare`, `History`) and contextual **PageIntro** cleanly above the workspace.
- Reorganizing the `Calculate` view into a desktop (`>=1280px`) two-column layout (`380px` sticky input panel + flexible results workspace), moving result-related actions (`Send to Compare`, `Save to History`) out of `CalculatorForm` into a dedicated `ResultsToolbar`.
- Replacing the semicircular SVG `PueGauge` with a prominent `PueInsightCard` (PUE, DCiE, Ideal baseline, Decimal-derived PUE delta, explanation) paired with an accessible discrete five-tier `PueTierLadder`.
- Aligning `ComparisonPanel`, `HistoryTable`, Chart.js visualizations, and shared UI primitives (`frontend/src/components/ui/`) with the Light Operations Console design tokens while keeping the initial JavaScript bundle (`129.94 KB` gzip) under the `130 KB` budget.

---

## 2. Initial Dashboard Problems

1. **Theme Initialization Bias:** `ThemeContext.tsx` queried `window.matchMedia("(prefers-color-scheme: dark)")` on first visit and wrote the initial theme into `localStorage` inside `useEffect`, causing OS dark-mode users to bypass light mode on first visit.
2. **Legacy Branding & Bulky Header:** `Header.tsx` displayed a generic `Activity` pulse icon beside a two-line title stack, and `favicon.svg` used a dark `#0B0F17` / `#38BDF8` oscilloscope waveform mismatched to an enterprise light console.
3. **Crowded Form & Displaced Result Actions:** `CalculatorForm.tsx` included `Send to Compare` and `Save to History` buttons directly inside the input card alongside form submission actions, blurring input setup vs. result actions.
4. **Semicircular Gauge & Equalized Result Hierarchy:** `ResultsDetails.tsx` placed the `PueGauge` needle dial alongside DCiE and small power cards inside a single nested container, diminishing PUE prominence and relying on an analog arc/needle gauge.
5. **Unstructured Navigation Context:** Tabs sat inside `<main>` without a consistent `PageIntro` header strip across views, and `5/12` grid sizing gave the input form excess desktop width (`~500px`) at the expense of results cards.

---

## 3. Final Design Direction

- **Theme Identity:** Light Operations Console centered on crisp light neutral canvas (`#F4F7F6`), pure white card surfaces (`#FFFFFF`), subtle muted panels (`#EEF3F2`), thin hairline borders (`#D7E1DF`), deep teal primary actions (`#0F766E` / `#115E59`), warm amber accents (`#D97706`), semantic success (`#15803D`), danger (`#B91C1C`), and accessible focus rings (`#0EA5A3`).
- **Geometry & Typography:** `16px` card radius (`--radius-card`), `10px` control radius (`--radius-control`), subtle surface shadows (`--shadow-card`), self-hosted `Inter Variable` font subsets, and `tabular-nums` across all power, PUE, DCiE, percentage, and delta metrics.
- **Visual Restraint:** Zero neon effects, zero glowing borders, zero excessive gradients, and full WCAG 2.2 AA contrast compliance in both light and dark modes.

---

## 4. Updated Frontend Component Architecture

```text
AppShell
├── Header
│   ├── BrandMark
│   ├── Product Name ("Data Centre Efficiency Analyzer")
│   └── HeaderControls (HealthBadge, Auth Status/Actions, ThemeToggle)
├── nav > TabBar (Calculate | Compare | History)
└── main#main-content
    ├── PageIntro (Title, Description, Compact Status Metadata)
    └── TabPanel
        ├── Calculate Workspace (grid: 380px sticky left on xl / minmax(0, 1fr) right)
        │   ├── CalculatorForm (Identity & Unit, Power Inputs, Optional IT Breakdown, Form Actions)
        │   └── ResultsPanel -> Lazy ResultsDetails
        │       ├── ResultsToolbar (Config Name, Request ID, Send to Compare, Save to History)
        │       ├── KpiRow (Total Facility, IT Equipment, Cooling, Other Facility)
        │       ├── PueInsightCard (PUE, EfficiencyBadge, DCiE, Ideal: 1.0000, Decimal Delta, Explanation)
        │       │   └── PueTierLadder (Discrete 5-tier ordered list with aria-current)
        │       ├── Power Breakdown Card -> ShareDonut (Lazy Chart.js Donut + Tabular Breakdown Table)
        │       └── ResultInsights (Calculation Explanation + Recommendations)
        ├── Compare Workspace -> Lazy ComparisonPanel (Configuration Setup, Summary/TieBadge, DeltaChips, Cards/Table, Lazy Chart.js Charts, Recommendations)
        └── History Workspace -> Lazy HistoryTable (Toolbar, AuthGateBanner/Read-Only Notice, Table, Pagination, DeleteDialog)
```

---

## 5. Updated Directory Structure

```text
frontend/
├── index.html
├── public/
│   ├── favicon.svg                                  (updated brand mark icon)
│   └── fonts/inter-*-wght-normal.woff2
└── src/
    ├── App.tsx                                      (updated workspace layout & tab shell)
    ├── styles/
    │   ├── tokens.css                               (updated Light/Dark semantic tokens)
    │   └── globals.css                              (updated theme bindings, focus ring, removed gauge CSS)
    ├── context/
    │   └── ThemeContext.tsx                         (light default, no matchMedia, explicit persist + useLayoutEffect)
    ├── components/
    │   ├── layout/
    │   │   ├── AppShell.tsx                         (added navigation landmark & 1360px container)
    │   │   ├── BrandMark.tsx                        (NEW: accessible inline SVG brand mark)
    │   │   ├── Header.tsx                           (compacted single-row operations header)
    │   │   ├── PageIntro.tsx                        (NEW: shared page title, description, compact status strip)
    │   │   ├── SkipLink.tsx
    │   │   └── ThemeToggle.tsx
    │   └── ui/                                      (realigned to 10px controls, 40px min height, light surfaces)
    └── features/
        ├── calculator/
        │   ├── CalculatorForm.tsx                   (4 structured sections, result actions removed)
        │   └── useCalculate.ts                      (focused exclusively on calculate mutation)
        ├── results/
        │   ├── EfficiencyBadge.tsx                  (shared EFFICIENCY_TIERS definition + badge)
        │   ├── KpiRow.tsx                           (NEW: 4 compact facility/overhead KPI cards)
        │   ├── PueInsightCard.tsx                   (NEW: primary hero PUE + DCiE + Decimal delta card)
        │   ├── PueTierLadder.tsx                    (NEW: discrete 5-tier ordered list replacing PueGauge)
        │   ├── Recommendations.tsx
        │   ├── ResultsDetails.tsx                   (orchestrates ResultsToolbar, KpiRow, PueInsightCard, Breakdown, Insights)
        │   ├── ResultsPanel.tsx
        │   ├── ResultsToolbar.tsx                   (NEW: config name, request ID, Send to Compare, Save to History)
        │   ├── ShareDonut.tsx                       (improved table spacing, IT subsystem chip, light borders)
        │   ├── ShareDonutChart.tsx                  (reads new semantic Chart.js tokens)
        │   └── useSaveConfiguration.ts              (NEW: lazy-chunked save mutation hook)
        ├── comparison/
        │   ├── ComparisonCharts.tsx                 (reads new semantic tokens)
        │   ├── ComparisonPanel.tsx                  (includes PageIntro, unified tables/cards, preserved tie rules)
        │   └── DeltaChips.tsx
        ├── history/
        │   ├── AuthGate.tsx
        │   ├── HistoryTable.tsx                     (includes PageIntro, clean table rows, preserved auth/delete recovery)
        │   └── Pagination.tsx
        └── health/
            └── ServiceHealthBanner.tsx
```

*(Removed: `frontend/src/features/results/PueGauge.tsx`)*

---

## 6. Design Token Changes

Updated `frontend/src/styles/tokens.css` with the Light Operations Console semantic palette on `:root` and `[data-theme="light"]`, while keeping dark overrides under `[data-theme="dark"]`:

| Token | Light Value | Dark Value |
|---|---|---|
| `--color-bg` | `#f4f7f6` | `#0b1312` |
| `--color-surface` | `#ffffff` | `#121d1b` |
| `--color-surface-subtle` | `#eef3f2` | `#1a2826` |
| `--color-border` | `#d7e1df` | `#263835` |
| `--color-text` | `#13201e` | `#f1f6f5` |
| `--color-text-muted` | `#5c6b68` | `#9eb0ac` |
| `--color-primary` | `#0f766e` | `#2dd4bf` |
| `--color-primary-strong` | `#115e59` | `#5eead4` |
| `--color-accent` | `#d97706` | `#f59e0b` |
| `--color-success` | `#15803d` | `#34d399` |
| `--color-danger` | `#b91c1c` | `#f87171` |
| `--color-focus` | `#0ea5a3` | `#2dd4bf` |
| `--radius-card` | `16px` | `16px` |
| `--radius-control` | `10px` | `10px` |
| `--shadow-card` | `0 1px 2px rgba(19, 32, 30, 0.06), 0 8px 24px rgba(19, 32, 30, 0.05)` | `0 1px 3px rgba(0, 0, 0, 0.36), 0 8px 24px rgba(0, 0, 0, 0.28)` |

Updated `frontend/src/styles/globals.css`:
- Bound `:focus-visible` outline to `var(--color-focus)`.
- Mapped Tailwind v4 `@theme inline` tokens (`--color-amber-accent`, `--color-focus-ring`, `--radius-ui`).
- Removed obsolete `.gauge-track`, `.gauge-stroke-*`, `.gauge-needle`, and `.gauge-hub` SVG gauge rules.

---

## 7. Theme Initialization Changes

- `frontend/index.html` and `app/templates/index.html` now set `<html lang="en" data-theme="light">` for zero-flicker initial light mode.
- `frontend/src/context/ThemeContext.tsx`:
  - `detectInitialTheme()` reads `localStorage.getItem("dca-theme")` only if `"light"` or `"dark"`, otherwise returns `"light"`.
  - Removed `window.matchMedia("(prefers-color-scheme: dark)")` detection.
  - `persistTheme()` is invoked strictly inside `setTheme` and `toggleTheme` (never on initial mount).
  - Uses `useLayoutEffect` and immediate DOM attribute updates inside `setTheme` / `toggleTheme` so child Chart.js canvases (`ShareDonutChart` and `ComparisonCharts`) always read the current theme's CSS custom properties after toggling.

---

## 8. New Branding and Favicon

- Replaced `frontend/public/favicon.svg` with a minimal 32×32 rounded-square mark (`#0F766E` background, simplified server rack silhouette, teal-to-amber accent gradient `#5EEAD4` → `#F59E0B`, and three ascending efficiency bars) containing no text and remaining legible at 16px and 32px.
- Created `frontend/src/components/layout/BrandMark.tsx` matching the favicon with `aria-hidden="true"`, rendered in `Header.tsx` beside **Data Centre Efficiency Analyzer**.
- Verified Vite builds `favicon.svg` into `app/static/dist/favicon.svg`, and FastAPI serves `/static/dist/favicon.svg` with HTTP `200` and `image/svg+xml` as linked in `app/templates/index.html`.

---

## 9. Calculator Layout Changes

- Reorganized `App.tsx` Calculate workspace into `lg:grid-cols-[360px_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)]` with `lg:sticky lg:top-[4.25rem]` on the input column.
- Structured `CalculatorForm.tsx` into four explicit sections:
  1. **Identity & Unit:** Optional configuration name and power unit selector (`kW`, `MW`, `W`) with ceiling pill.
  2. **Power Inputs:** Total Facility Power, IT Equipment Power, Cooling Power, and live read-only Decimal-derived Other Facility Power preview.
  3. **IT Equipment Breakdown (Optional):** Collapsible section with Servers, Storage, Networking inputs (omitted when blank, never coerced to zero) and direct IT cross-check toggle.
  4. **Form Actions:** Prominent full-width `Calculate Efficiency` primary button, `Reference Example`, and `Clear`.
- Removed `Send to Compare` and `Save to History` from `CalculatorForm.tsx` with zero duplicate action callbacks.

---

## 10. Results Workspace Changes

- **`ResultsToolbar.tsx`:** Displays configuration name, power unit badge, backend `X-Request-ID` badge (`req: ...`), `Send to Compare`, and `Save to History` (disabled with explanatory helper text when auth/read-only/readiness prevents saving; hidden when no valid result exists).
- **`KpiRow.tsx`:** Displays four compact KPI cards (`Total Facility Power`, `IT Equipment Power`, `Cooling Power`, `Other Facility Power`) with `tabular-nums`, unit formatting via `formatPower()`, and facility share percentages via `formatSharePercent()`.
- **`PueInsightCard.tsx`:** Emphasized with a primary teal left border (`border-l-4 border-l-accent`), 4xl/5xl tabular PUE readout, `EfficiencyBadge`, companion DCiE panel, `Ideal: 1.0000`, Decimal-derived PUE delta (`+0.6000 above ideal` or `0.0000 at ideal baseline` via `Decimal` and `formatSignedDelta`), `pue_explanation`, and `PueTierLadder`.
- **`ShareDonut.tsx` & `ShareDonutChart.tsx`:** Preserved lazy-loaded Chart.js v4 doughnut chart updated to Light Operations Console palette (`--share-it`, `--share-cooling`, `--share-other`, `--color-surface`, `--color-text`) paired with a clean tabular breakdown table and optional IT subsystem summary line.
- **Secondary Insights:** Kept `Calculation Explanation` and severity-styled `Recommendations` secondary below the breakdown card.

---

## 11. PUE Gauge Replacement

- Permanently removed `frontend/src/features/results/PueGauge.tsx` and its `.gauge-*` CSS rules.
- Introduced `frontend/src/features/results/PueTierLadder.tsx` rendering an accessible `<ol aria-label="Efficiency classification tiers">` with the five discrete tiers (`Ideal`, `Very Efficient`, `Efficient`, `Moderate`, `Inefficient`) sourced from `EFFICIENCY_TIERS` in `EfficiencyBadge.tsx` without duplicating numeric PUE thresholds.
- Active tier is identified solely via `result.efficiency_tier`, marked with `aria-current="true"`, check icon, border emphasis, and semantic tier badge styling; renders as vertical chips on `<768px` mobile and 5 discrete horizontal segments on `>=768px` tablet and desktop.

---

## 12. Compare and History Redesign

- **Compare Tab (`ComparisonPanel.tsx`, `ComparisonCharts.tsx`, `DeltaChips.tsx`):** Unified with `PageIntro`, white surface cards, `10px` input/select controls, updated Chart.js semantic bar colors (`PUE Comparison Chart` and `Stacked Power Breakdown`), crisp comparison metric cards and table, preserved duplicate-name rejection, `Winner` / `TieBadge` / `DeltaChips` behavior, and zero misleading A-vs-A labels when `is_tie: true`.
- **History Tab (`HistoryTable.tsx`, `AuthGate.tsx`, `Pagination.tsx`, `DeleteDialog.tsx`):** Unified with `PageIntro`, clean toolbar (`Connect API Key`, `Lock Session`, `Refresh`), preserved `AuthGateBanner` and `readonly-mode-banner`, clean tabular styling, pagination controls (`10/25/50/100/200`), and `DeleteDialog` recovery with correlated `X-Request-ID` display.
- **Toast Fix:** Wrapped toast items in an opaque `bg-bg-surface` container inside `ToastViewport.tsx` so translucent alert background tints never bleed underlying text in dark mode.

---

## 13. Responsive Design Implementation

- **Desktop (`>=1280px`):** Verified `380px` sticky left form column, remaining width results column (`~828px+`), 4-across `KpiRow`, prominent `PueInsightCard`, 5-column `PueTierLadder`, and side-by-side `ShareDonut`.
- **Tablet (`768px–1279px`):** Verified single-column layout at `768px` and `360px` sidebar + results column at `1024px–1279px`, 2×2 `KpiRow`, 5-column `PueTierLadder`, and `0px` horizontal overflow.
- **Mobile (`360×800`):** Verified compact wrapping header, horizontally scrollable segmented `TabBar`, stacked form above results, 2×2 KPI cards, vertical `PueTierLadder` chips, stacked donut & breakdown table, viewport-constrained dialogs (`max-h-[calc(100dvh-2rem)]`), and `0px` horizontal overflow across `Calculate`, `Compare`, and `History`.

---

## 14. Accessibility and CSP Verification

- **WCAG 2.2 AA (`@axe-core/playwright`):** Verified zero `critical` or `serious` violations across `Calculate`, `Compare`, and `History` in both **Light** and **Dark** themes, including OS dark-mode emulation (`colorScheme: "dark"`) confirming light-mode default.
- **Semantic & ARIA Invariants:** Verified single `<h1>` per active tab view (`PageIntro`), `<nav aria-label="Dashboard sections">` landmark, `aria-hidden="true"` on `BrandMark`, `aria-current="true"` on the single active `PueTierLadder` item, native `<dialog>` focus trapping, and `prefers-reduced-motion` support.
- **Strict CSP:** Confirmed zero `securitypolicyviolation` events, zero console/page errors, zero inline `<script>` / `<style>` elements, zero `style=` attributes, and self-hosted `Inter Variable` fonts.

---

## 15. Backend Modifications

- Modified **only** `app/templates/index.html` line 2 (`<html lang="en">` → `<html lang="en" data-theme="light">`). Preserved Vite manifest resolution, SRI hashes, metadata attributes, and `<link rel="icon" type="image/svg+xml" href="/static/dist/favicon.svg" />`.
- Zero changes to `app/core/`, `app/schemas/`, `app/services/`, `app/repository/`, `app/api/`, `app/config.py`, `app/main.py`, or database migrations.
- Updated compiled production assets in `app/static/dist/` via `npm run build`.

---

## 16. Files Created

- `frontend/src/components/layout/BrandMark.tsx`
- `frontend/src/components/layout/PageIntro.tsx`
- `frontend/src/features/results/ResultsToolbar.tsx`
- `frontend/src/features/results/KpiRow.tsx`
- `frontend/src/features/results/PueInsightCard.tsx`
- `frontend/src/features/results/PueTierLadder.tsx`
- `frontend/src/features/results/useSaveConfiguration.ts`
- `docs/dashboard-restructure-implementation-report.md`

---

## 17. Files Modified

- `app/templates/index.html`
- `frontend/index.html`
- `frontend/public/favicon.svg`
- `frontend/src/App.tsx`
- `frontend/src/context/ThemeContext.tsx`
- `frontend/src/styles/tokens.css`
- `frontend/src/styles/globals.css`
- `frontend/src/components/layout/AppShell.tsx`
- `frontend/src/components/layout/Header.tsx`
- `frontend/src/components/layout/ThemeToggle.tsx`
- `frontend/src/components/ui/Badge.tsx`
- `frontend/src/components/ui/Button.tsx`
- `frontend/src/components/ui/Card.tsx`
- `frontend/src/components/ui/Dialog.tsx`
- `frontend/src/components/ui/EmptyState.tsx`
- `frontend/src/components/ui/ErrorBanner.tsx`
- `frontend/src/components/ui/IconButton.tsx`
- `frontend/src/components/ui/Input.tsx`
- `frontend/src/components/ui/Skeleton.tsx`
- `frontend/src/components/ui/Tabs.tsx`
- `frontend/src/components/ui/ToastViewport.tsx`
- `frontend/src/components/ui/UnitSelect.tsx`
- `frontend/src/features/calculator/CalculatorForm.tsx`
- `frontend/src/features/calculator/useCalculate.ts`
- `frontend/src/features/comparison/ComparisonCharts.tsx`
- `frontend/src/features/comparison/ComparisonPanel.tsx`
- `frontend/src/features/comparison/DeltaChips.tsx`
- `frontend/src/features/health/ServiceHealthBanner.tsx`
- `frontend/src/features/history/AuthGate.tsx`
- `frontend/src/features/history/HistoryTable.tsx`
- `frontend/src/features/history/Pagination.tsx`
- `frontend/src/features/results/EfficiencyBadge.tsx`
- `frontend/src/features/results/Recommendations.tsx`
- `frontend/src/features/results/ResultsDetails.tsx`
- `frontend/src/features/results/ResultsPanel.tsx`
- `frontend/src/features/results/ShareDonut.tsx`
- `frontend/src/features/results/ShareDonutChart.tsx`
- `frontend/src/lib/validation/schemas.ts` (moved UI-only `DEFAULT_COMPARISON_VALUES` default strings to `ComparisonPanel.tsx`; all Zod schemas preserved intact)
- `frontend/tests/components/calculator.test.tsx`
- `frontend/tests/components/results.test.tsx`
- `frontend/tests/e2e/accessibility.spec.ts`
- `frontend/tests/e2e/smoke.spec.ts`

*(Plus rebuilt compiled SPA artifacts in `app/static/dist/`.)*

---

## 18. Files Removed

- `frontend/src/features/results/PueGauge.tsx`

---

## 19. Testing Results

All checks below were executed **after the final code edit** and observed passing:

### 19.1 Frontend Verification (`cd frontend`)

| Check | Command | Result | Details |
|---|---|---|---|
| Prettier Check | `npm run format:check` | **PASSED** | `All matched files use Prettier code style!` |
| ESLint | `npm run lint` | **PASSED** | Zero errors or warnings |
| TypeScript | `npm run typecheck` | **PASSED** | `tsc --noEmit` strict mode clean |
| Unit & Component Tests | `npm run test:coverage` | **PASSED** | `7` test files passed, `31` tests passed (`31`); V8 coverage: `83.08%` Stmts / `75.00%` Branch / `71.42%` Funcs / `83.08%` Lines |
| Production Build | `npm run build` | **PASSED** | Built cleanly to `../app/static/dist/` (`3.56s`) |
| Bundle Size Check | `npm run check:size` | **PASSED** | Initial JS `129.94 KB`, Charts `56.15 KB`, CSS `7.47 KB` |
| OpenAPI Contract Parity | `npm run check:openapi` | **PASSED** | `OpenAPI contract parity verified across all /api/v1/* and /health/* schemas.` |
| Playwright E2E + axe-core | `npm run test:e2e` | **PASSED** | `5 passed (23.8s)` (`accessibility.spec.ts`, `auth.spec.ts`, `comparison-tie.spec.ts`, `decimal-r15.spec.ts`, `smoke.spec.ts`) |
| Production Dependency Audit | `npm audit --omit=dev --audit-level=high` | **PASSED** | `found 0 vulnerabilities` |

### 19.2 Visual & Live Browser Inspection

Inspected live FastAPI + built React SPA screenshots across:
- Light desktop (`1280×900`, empty state, calculated state, Compare tab, History tab)
- Light tablet (`768×1024`)
- Light mobile (`360×800`)
- Dark desktop (`1280×900`)
- Dark mobile (`360×800`)

Verified `0px` horizontal overflow (`scrollWidth - innerWidth === 0`) at `1280px`, `768px`, and `360px`, HTTP `200` (`image/svg+xml`) for `/static/dist/favicon.svg`, crisp dark-mode Chart.js legend/border rendering after theme toggle, and opaque toast notifications.

### 19.3 Backend Regression Verification (project root)

| Check | Command | Result | Details |
|---|---|---|---|
| Ruff Format Check | `.venv/bin/ruff format --check .` | **PASSED** | `57 files already formatted` |
| Ruff Lint Check | `.venv/bin/ruff check .` | **PASSED** | `All checks passed!` |
| Mypy Static Check | `.venv/bin/mypy app` | **PASSED** | `Success: no issues found in 36 source files` |
| Pytest Suite | `.venv/bin/pytest -v` | **PASSED** | `73 passed` in `1.72s` |
| Pip Audit | `.venv/bin/pip-audit -r requirements.lock` | **PASSED** | `No known vulnerabilities found` |

---

## 20. Bundle-Size Results

Measured via `cd frontend && npm run build && npm run check:size` after the final edit:

| Asset / Chunk | Raw Size | Gzip Size | Budget | Status |
|---|---:|---:|---:|---|
| Initial JS (`assets/index-CshU2Io1.js`) | `400.52 KB` | `129.94 KB` | `<= 130.00 KB` | **PASS** |
| Lazy Charts JS (`assets/charts-BiiFbIJq.js`) | `161.42 KB` | `56.15 KB` | `<= 60.00 KB` | **PASS** |
| Initial CSS (`assets/index-mq7DmsOY.css`) | `35.85 KB` | `7.47 KB` | `<= 30.00 KB` | **PASS** |

Chart.js remains strictly lazy-loaded (`ShareDonutChart` and `ComparisonCharts` are excluded from the initial entry bundle).

---

## 21. Known Issues and Limitations

- **Initial JS Budget Headroom:** At `129.94 KB` gzip against the `130.00 KB` ceiling, the initial entry chunk has minimal remaining headroom (`~61 bytes`) primarily because `schemas.ts` exports `comparisonFormSchema` and `operatorApiKeySchema` alongside `calculatorFormSchema`. Keeping `schemas.ts` validation definitions unmodified preserved existing schema parity; future feature additions to the initial Calculate bundle should extract lazy schemas into dedicated modules.
- **No Unaudited Skips:** All automated checks listed in Section 19 ran directly and passed without skipped assertions. No Docker container build was executed as part of this UI restructure.

---

## 22. Final Acceptance Status

- **Visual Acceptance:** All Light Operations Console design tokens, default light mode, new favicon/brand mark, compact header, segmented tabs, desktop 380px/1fr two-column calculator layout, `ResultsToolbar`, 4 KPI cards, `PueInsightCard`, discrete 5-tier `PueTierLadder` (with `PueGauge` removed), consistent `Compare` and `History` tabs, and `360px` mobile responsiveness are **implemented and verified**.
- **Functional Acceptance:** Decimal precision (50 digits, `ROUND_HALF_UP`), optional IT breakdown omission, `Save to History`, `Send to Compare`, tie detection, pagination, delete error recovery, volatile API-key auth, health polling, and theme persistence are **verified passing**.
- **Technical Acceptance:** Existing React 19 / Vite 6 / Tailwind v4 / Chart.js v4 / FastAPI architecture preserved, zero new dependencies, zero inline styles/scripts, zero CSP violations, OpenAPI parity verified, bundle budgets satisfied, and all `31` Vitest + `5` Playwright E2E + `73` Pytest tests **passing**.
