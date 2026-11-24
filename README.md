# Cloud-Based Data Centre Power Consumption and Efficiency Analyzer

An interactive, modular full-stack web application built with **Python FastAPI**, **HTML5/CSS3/Vanilla JavaScript**, **Chart.js**, and optional **SQLite** persistence to evaluate data centre electricity usage using standard industry efficiency metrics (**PUE** and **DCiE**), compare alternative infrastructure configurations, and deploy reliably on **AWS EC2**.

---

## 1. Project Overview & Problem Statement

### Problem Statement
Data centres consume substantial electricity not only for computing hardware (servers, storage, and networking) but also for cooling systems, power distribution, uninterruptible power supplies (UPS), and facility lighting. Without clear visibility into how total facility power splits between IT workloads and infrastructure overhead, operators and students analyzing facility efficiency struggle to quantify waste, compare cooling upgrades, or interpret standard energy metrics consistently.

### Solution Overview
This application provides a clean, browser-based monitoring dashboard and calculation engine that:
- Separates **IT Equipment Power** (Servers + Storage + Networking, or direct total) from **Cooling Power** and **Other Facility Power**.
- Automatically computes **Power Usage Effectiveness (PUE)** and **Data Centre Infrastructure Efficiency (DCiE)** strictly from validated inputs.
- Classifies facility efficiency against clearly documented industry thresholds relative to the theoretical ideal (`PUE = 1.00`).
- Compares multiple facility configurations side-by-side with dynamic **Chart.js** analytics and rule-based recommendations.
- Optionally persists evaluated configurations in **SQLite** for history tracking and reloadable demonstrations.

---

## 2. Project Objectives

1. Calculate **PUE**, **DCiE (%)**, and **Other Facility Power** accurately with strict mathematical validation.
2. Enforce consistent unit usage (`kW`, `MW`, or `W`) and prevent invalid physical configurations (such as facility power smaller than IT + cooling power, negative loads, zero IT power, or division by zero).
3. Present real-time KPI cards, plain-English explanations, and efficiency status indicators in a responsive web dashboard.
4. Enable side-by-side comparison of multiple configurations (e.g., *Traditional*, *Improved Cooling*, *Optimized*) with live updating charts.
5. Generate transparent, rule-based efficiency recommendations strictly from entered inputs and computed metrics.
6. Support optional local **SQLite** configuration history (`ENABLE_HISTORY_DB=true|false`) and **AWS EC2** production deployment.

---

## 3. Software & Hardware Requirements

### Software Stack
- **Operating System:** Ubuntu Linux (verified on Ubuntu 26.04.1 LTS; compatible with Ubuntu 22.04/24.04 LTS on EC2)
- **Language & Runtime:** Python 3.10+ (verified on Python 3.14.4)
- **Backend Framework:** FastAPI + Uvicorn + Pydantic v2 + Jinja2 + python-dotenv
- **Frontend Stack:** HTML5, CSS3, Vanilla ES-Module JavaScript, Chart.js (`app/static/assets/chart.umd.min.js`)
- **Database:** Python standard-library `sqlite3` (optional configuration history)
- **Testing:** `pytest` + `httpx` (`fastapi.testclient.TestClient`)
- **Cloud & Deployment:** AWS EC2 (Ubuntu LTS), `systemd` (and optional Nginx reverse proxy)
- **Version Control:** Git and GitHub

### Hardware / VM Requirements
- **Local VM (Oracle VirtualBox):** 2+ vCPUs, 2+ GB RAM, 10+ GB free disk space
- **AWS EC2 Deployment:** `t3.micro` or `t2.micro` instance (1–2 vCPUs, 1 GB RAM, 8–16 GB `gp3` EBS volume)

---

## 4. System Architecture & Data Flow

Detailed architectural diagrams and component notes are documented in [docs/architecture.md](docs/architecture.md).

```text
data-centre-efficiency-analyzer/
├── app/
│   ├── __init__.py
│   ├── config.py                     # Environment variable configuration
│   ├── main.py                       # FastAPI app, lifespan DB init, exception handlers
│   ├── schemas.py                    # Pydantic v2 validation & response schemas
│   ├── api/
│   │   ├── __init__.py
│   │   └── routes.py                 # Dashboard HTML & JSON REST routes
│   ├── core/
│   │   ├── __init__.py
│   │   └── calculations.py           # Exact Decimal math, PUE/DCiE, comparisons
│   ├── services/
│   │   ├── __init__.py
│   │   └── recommendations.py        # Rule-based recommendation engine
│   ├── database/
│   │   ├── __init__.py
│   │   ├── db.py                     # SQLite schema initialization & health check
│   │   └── models.py                 # CRUD functions for saved configurations
│   ├── templates/
│   │   └── index.html                # Responsive dashboard HTML5 layout
│   └── static/
│       ├── assets/chart.umd.min.js   # Local Chart.js UMD bundle
│       ├── css/styles.css            # Responsive CSS3 grid/card styling
│       └── js/
│           ├── api.js                # Fetch API wrapper
│           ├── charts.js             # Chart.js rendering & dynamic updates
│           └── app.js                # Dashboard, calculator, comparison, & history UI
├── deploy/
│   ├── data-centre-analyzer.service  # Production systemd unit file for EC2
│   └── nginx-data-centre-analyzer.conf # Optional Nginx port-80 reverse proxy
├── docs/
│   ├── architecture.md               # Architecture, schema, & data flow
│   ├── deployment.md                 # AWS EC2 deployment & maintenance guide
│   └── viva_guide.md                 # Viva Q&A & report screenshot checklist
├── tests/
│   ├── __init__.py
│   ├── test_calculations.py          # Core math & threshold tests
│   ├── test_validation.py            # Boundary & invalid input rejection tests
│   └── test_api.py                   # FastAPI endpoint & SQLite integration tests
├── .env.example
├── .gitignore
├── requirements.txt
├── README.md
└── run.py                            # Uvicorn entry point
```

### Data Flow Summary
1. Browser loads `GET /`, receiving `index.html`, `styles.css`, `chart.umd.min.js`, and modular ES scripts (`app.js`, `api.js`, `charts.js`).
2. JavaScript calls `GET /health` to display live API and SQLite readiness.
3. Calculator submissions invoke `POST /api/calculate` via `fetch()`; FastAPI validates inputs in `schemas.py`, computes exact metrics in `calculations.py`, builds grounded advice in `recommendations.py`, and updates KPI cards, explanations, and Charts 1 & 2.
4. Multi-configuration comparisons invoke `POST /api/compare`, returning ranked configurations, power savings (when IT loads match), chart arrays, and comparative recommendations for Charts 3 & 4.
5. Optional configuration history operations (`GET /api/configurations`, `POST /api/configurations`, `DELETE /api/configurations/{id}`) persist server-calculated metrics in SQLite when `ENABLE_HISTORY_DB=true`.

---

## 5. Mathematical Formulas & Validation Rules

### Core Formulas
- **IT Equipment Power:**
  $$\text{IT Equipment Power} = \text{Servers} + \text{Storage} + \text{Networking}$$
- **Power Usage Effectiveness (PUE):**
  $$\text{PUE} = \frac{\text{Total Facility Power}}{\text{IT Equipment Power}}$$
  *(Theoretical Ideal = **1.00**; values closer to 1.00 indicate lower overhead.)*
- **Data Centre Infrastructure Efficiency (DCiE):**
  $$\text{DCiE (\%)} = \left(\frac{\text{IT Equipment Power}}{\text{Total Facility Power}}\right) \times 100$$
  *(Higher DCiE indicates better infrastructure efficiency; mathematically $\text{DCiE} = 100 / \text{PUE}$.)*
- **Other Facility Power:**
  $$\text{Other Facility Power} = \text{Total Facility Power} - \text{IT Equipment Power} - \text{Cooling Power}$$

### Verified Reference Example
| Parameter | Value |
|---|---:|
| IT Equipment Power | `500 kW` (e.g., 350 Servers + 100 Storage + 50 Networking) |
| Cooling Power | `200 kW` |
| Total Facility Power | `800 kW` |
| **Other Facility Power** | **`100 kW`** (`12.5%`) |
| **Calculated PUE** | **`1.60`** (*Moderate*) |
| **Calculated DCiE** | **`62.5%`** |

### Documented Efficiency Thresholds
| PUE Range | DCiE Equivalent | Status | Meaning |
|---|---|---|---|
| `PUE == 1.00` | `100.0%` | Theoretical Ideal | 100% of electricity powers IT equipment |
| `1.00 < PUE <= 1.20` | `83.3% – 99.9%` | Very Efficient | Minimal cooling and non-IT overhead |
| `1.20 < PUE <= 1.50` | `66.7% – 83.3%` | Efficient | Well-managed modern infrastructure |
| `1.50 < PUE <= 2.00` | `50.0% – 66.7%` | Moderate | Standard enterprise facility; room to optimize |
| `PUE > 2.00` | `< 50.0%` | Inefficient | Overhead exceeds IT equipment power |

### Enforced Backend Validation Rules
1. All inputs in a request or comparison must share a single unit (`kW`, `MW`, or `W`).
2. `IT Equipment Power > 0` (must be strictly positive).
3. `Cooling Power >= 0` (cannot be negative).
4. `Total Facility Power > 0` (must be strictly positive).
5. `Total Facility Power >= IT Equipment Power + Cooling Power` (prevents negative `Other Facility Power`).
6. Empty strings, booleans, `NaN`, `Infinity`, `-Infinity`, and non-numeric strings are rejected (`422`).
7. Explicit zero-division guards exist in both schema validation and core calculation functions.
8. `PUE` and `DCiE` cannot be manually submitted by clients (`extra="forbid"` on request schemas); all metrics are computed server-side using `decimal.Decimal` to eliminate floating-point drift.

---

## 6. Backend, Frontend & Database Implementation

- **Backend (`app/`):** FastAPI application initialized via `create_app()` in `app/main.py` with a startup `lifespan` hook, global `RequestValidationError`/`HTTPException`/500 handlers, and clean separation between `routes.py` (HTTP), `schemas.py` (Pydantic validation), `calculations.py` (pure domain math), and `recommendations.py` (rule-based guidance).
- **Frontend (`app/templates/`, `app/static/`):** Responsive HTML5 + CSS3 layout (4-column KPI grid on desktop collapsing to 2 columns on tablets and 1 column on mobile) paired with modular Vanilla JavaScript (`api.js`, `charts.js`, `app.js`). Chart.js is bundled locally (`app/static/assets/chart.umd.min.js`) so analytics work offline during live demonstrations.
- **Database (`app/database/`):** Uses Python's built-in `sqlite3` module without heavy ORM dependencies. Setting `ENABLE_HISTORY_DB=false` disables SQLite initialization while keeping calculation, comparison, and charts fully operational.

---

## 7. Local Execution & Testing Commands

### Run Locally (Ubuntu Linux)
```bash
# 1. Create and activate the virtual environment
python3 -m venv .venv
source .venv/bin/activate

# 2. Install dependencies
pip install -r requirements.txt

# 3. (Optional) Copy environment config
cp .env.example .env

# 4. Start the FastAPI server
python run.py
```

Access locally:
- **Dashboard:** http://127.0.0.1:8000
- **Swagger UI:** http://127.0.0.1:8000/docs
- **Health Check:** http://127.0.0.1:8000/health

### Testing Methodology & Execution
The `tests/` directory uses `pytest` and FastAPI's `TestClient` with isolated temporary SQLite databases (`tmp_path`) to test:
- Exact mathematical outputs (`500 / 200 / 800` -> `PUE 1.60`, `DCiE 62.5%`, `Other 100.0`), ideal `1.00`, IEEE-754 decimal edge cases, and PUE threshold boundaries (`tests/test_calculations.py`).
- Zero/negative inputs, `NaN`/`Infinity`/booleans, inconsistent IT sums, `Total < IT + Cooling`, mixed comparison units, and forbidden manual `pue`/`dcie` injection (`tests/test_validation.py`).
- All REST endpoints, static asset serving, Swagger schema availability, SQLite CRUD lifecycle, and `ENABLE_HISTORY_DB=false` behavior (`tests/test_api.py`).

Run tests:
```bash
source .venv/bin/activate
pytest -v
```

---

## 8. API Reference

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/` | Serve responsive web dashboard |
| `GET` | `/health` | Return service & database health JSON |
| `POST` | `/api/calculate` | Compute PUE, DCiE, other power, & recommendations |
| `POST` | `/api/compare` | Compare 2–20 named configurations & chart series |
| `GET` | `/api/configurations` | Retrieve saved configurations from SQLite |
| `POST` | `/api/configurations` | Validate, calculate server-side, and persist to SQLite |
| `DELETE` | `/api/configurations/{id}` | Remove a saved configuration by ID |

---

## 9. AWS EC2 Deployment Summary

Production deployment uses Uvicorn bound to `0.0.0.0:8000` managed by `systemd` ([deploy/data-centre-analyzer.service](deploy/data-centre-analyzer.service)) and secured behind an EC2 Security Group (SSH restricted to your IP; port `8000` or Nginx port `80` open for dashboard traffic).

Full step-by-step instructions, Free Tier / Public IPv4 cost notes, `systemd` setup, and shutdown/cleanup steps are provided in [docs/deployment.md](docs/deployment.md).

---

## 10. Project Limitations & Future Improvements

### Current Limitations
- Uses point-in-time user-entered power snapshots rather than live hardware telemetry sensors (SNMP/IPMI/smart PDUs).
- Rule-based recommendations rely strictly on aggregate IT, cooling, and remaining facility power rather than granular ambient temperature, humidity, or workload scheduling data.
- Single-instance SQLite storage suits academic and single-node deployments rather than multi-region high-concurrency writes.
- No user authentication/multi-tenant role separation (intended for single-user or demonstration usage).

### Future Improvements
- Time-series energy logging to track seasonal PUE variations across hours, days, and months.
- CSV/JSON export and printable PDF efficiency audit reports.
- Optional electricity tariff and carbon-intensity inputs to estimate operating cost and CO₂ footprint alongside PUE.
- Integration with real facility telemetry APIs or cloud monitoring agents.

---

## 11. Additional Documentation

- [System Architecture & Schema](docs/architecture.md)
- [AWS EC2 Deployment Guide](docs/deployment.md)
- [Viva Preparation & Screenshot Checklist](docs/viva_guide.md)
