# System Architecture

## 1. Architectural Overview

The **Cloud-Based Data Centre Power Consumption and Efficiency Analyzer** uses a lightweight, modular three-layer web architecture designed for clarity, local Ubuntu execution, and straightforward AWS EC2 deployment:

1. **Presentation Layer (Frontend)**: HTML5 (`app/templates/index.html`), CSS3 (`app/static/css/styles.css`), Vanilla JavaScript (`app/static/js/app.js`), and Chart.js (visual analytics).
2. **Application & API Layer (Backend)**: Python FastAPI (`app/main.py`, `app/api/routes.py`, `app/schemas.py`) serving both the dashboard page and structured JSON REST endpoints.
3. **Domain & Persistence Layer**:
   - **Calculation Engine** (`app/core/calculations.py`): Validates power inputs and computes PUE, DCiE, Other Facility Power, power shares, and efficiency ratings using exact `Decimal` arithmetic.
   - **Recommendation Service** (`app/services/recommendations.py`): Generates rule-based recommendations strictly from validated user inputs and calculated outputs.
   - **Optional SQLite Persistence** (`app/database/db.py`, `app/database/models.py`): Lightweight standard-library `sqlite3` storage for saving, listing, and deleting configuration history.

---

## 2. Project Directory Structure

```text
data-centre-efficiency-analyzer/
├── app/
│   ├── __init__.py
│   ├── config.py                # Environment-based runtime configuration
│   ├── main.py                  # FastAPI app factory, static mount, exception handlers
│   ├── schemas.py               # Pydantic v2 request/response schemas & validation
│   ├── api/
│   │   ├── __init__.py
│   │   └── routes.py            # REST endpoints & dashboard HTML route
│   ├── core/
│   │   ├── __init__.py
│   │   └── calculations.py      # PUE, DCiE, other facility power, & comparison logic
│   ├── services/
│   │   ├── __init__.py
│   │   └── recommendations.py   # Rule-based recommendation engine
│   ├── database/
│   │   ├── __init__.py
│   │   ├── db.py                # SQLite connection management & schema initialization
│   │   └── models.py            # CRUD repository functions for saved configurations
│   ├── templates/
│   │   └── index.html           # Dashboard, calculator, comparison, & history UI
│   └── static/
│       ├── css/
│       │   └── styles.css       # Responsive dashboard styling
│       ├── js/
│       │   └── app.js           # Fetch API integration, DOM state, & Chart.js charts
│       └── assets/              # Static icons/assets
├── tests/
│   ├── __init__.py
│   ├── test_calculations.py     # Mathematical unit tests
│   ├── test_validation.py       # Edge-case and invalid input tests
│   └── test_api.py              # FastAPI endpoint & SQLite integration tests
├── docs/
│   ├── architecture.md          # System architecture & data flow documentation
│   └── deployment.md            # AWS EC2 setup, systemd, and operations guide
├── .env.example                 # Template for environment variables
├── .gitignore                   # Excludes .venv, .env, *.db, caches
├── requirements.txt             # Python dependencies
├── README.md                    # Complete project & viva guide
└── run.py                       # Uvicorn entry point
```

---

## 3. Component Interactions & Data Flow

```mermaid
flowchart LR
    User["User Browser (HTML5 / CSS3 / JS + Chart.js)"] -->|GET /| Main["FastAPI App (app/main.py)"]
    User -->|POST /api/calculate| Routes["API Router (app/api/routes.py)"]
    User -->|POST /api/compare| Routes
    User -->|GET, POST, DELETE /api/configurations| Routes

    Routes --> Schemas["Pydantic Schemas (app/schemas.py)"]
    Schemas --> Calc["Calculation Engine (app/core/calculations.py)"]
    Calc --> Recs["Recommendation Service (app/services/recommendations.py)"]
    Routes --> DB["SQLite Repository (app/database/models.py & db.py)"]
    DB --> SQLite[("SQLite DB (configurations.db)")]
```

### Request Lifecycle

1. **Page Load (`GET /`)**: FastAPI serves `app/templates/index.html` and static assets under `/static`. The browser initializes default reference metrics, fetches saved history from `GET /api/configurations` (if history DB is enabled), and renders Chart.js visualizations.
2. **Single Calculation (`POST /api/calculate`)**:
   - Browser sends JSON containing IT power (either `servers_power`, `storage_power`, `networking_power` or direct `it_equipment_power`), `cooling_power`, `total_facility_power`, and `unit`.
   - `schemas.py` validates finite numeric inputs and cross-field constraints (`IT > 0`, `Cooling >= 0`, `Total > 0`, `Total >= IT + Cooling`).
   - `calculations.py` computes `other_facility_power`, `pue`, `dcie`, power percentages, and efficiency tier.
   - `recommendations.py` produces targeted recommendations based strictly on those computed metrics.
   - FastAPI returns structured JSON (`200 OK`) or clear validation details (`422 Unprocessable Entity`).
3. **Multi-Configuration Comparison (`POST /api/compare`)**:
   - Accepts 2 or more named configurations using a shared unit.
   - Validates and calculates each configuration independently, identifies the best/worst PUE & DCiE, computes potential savings, and returns comparison data + chart-ready arrays + comparative recommendations.
4. **Optional Configuration History (`/api/configurations`)**:
   - When `ENABLE_HISTORY_DB=true`, `POST /api/configurations` validates and calculates metrics on the server (never trusting client-entered PUE/DCiE), stores the record in SQLite, and returns the saved entry.
   - `GET /api/configurations` lists saved entries ordered newest-first; `DELETE /api/configurations/{id}` removes an entry by ID.

---

## 4. Mathematical Model & Thresholds

- **IT Equipment Power**: $\text{IT} = \text{Servers} + \text{Storage} + \text{Networking}$ (or direct positive input)
- **Power Usage Effectiveness**: $\text{PUE} = \frac{\text{Total Facility Power}}{\text{IT Equipment Power}}$ (Theoretical Ideal = $1.00$)
- **Data Centre Infrastructure Efficiency**: $\text{DCiE} = \left(\frac{\text{IT Equipment Power}}{\text{Total Facility Power}}\right) \times 100\%$
- **Other Facility Power**: $\text{Other} = \text{Total Facility Power} - \text{IT Equipment Power} - \text{Cooling Power}$

### Documented Efficiency Thresholds

| PUE Range | Equivalent DCiE | Status Label | Interpretation |
|---|---|---|---|
| `PUE == 1.00` | `100.0%` | Theoretical Ideal | All facility electricity powers IT equipment (zero overhead) |
| `1.00 < PUE <= 1.20` | `83.3% – 99.9%` | Very Efficient | High-efficiency cooling and minimal distribution loss |
| `1.20 < PUE <= 1.50` | `66.7% – 83.3%` | Efficient | Well-optimized modern infrastructure |
| `1.50 < PUE <= 2.00` | `50.0% – 66.7%` | Moderate | Typical baseline; measurable savings likely in cooling/overhead |
| `PUE > 2.00` | `< 50.0%` | Inefficient | Overhead exceeds IT equipment power; optimization required |

---

## 5. Database Schema (Optional SQLite Storage)

Stored in `DATABASE_PATH` (default `data/configurations.db`) via Python's standard-library `sqlite3`:

```sql
CREATE TABLE IF NOT EXISTS configurations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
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
    efficiency_status TEXT NOT NULL,
    created_at TEXT NOT NULL
);
```

Because `ENABLE_HISTORY_DB=false` disables DB initialization cleanly, the core calculator and comparison modules remain functional even without persistent storage.
