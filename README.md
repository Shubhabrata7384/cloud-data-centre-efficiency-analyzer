# ⚡ Cloud-Based Data Centre Power Consumption and Efficiency Analyzer

<p align="center">

  <strong>A Smart Energy Monitoring and Efficiency Analysis Platform</strong>

  <br>

  Calculate PUE, DCiE, analyze power consumption, and compare data centre configurations through an interactive dashboard.

</p>

<p align="center">

  <img src="https://img.shields.io/badge/Python-3.12+-blue?logo=python" alt="Python">

  <img src="https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi" alt="FastAPI">

  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react" alt="React">

  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?logo=typescript" alt="TypeScript">

  <img src="https://img.shields.io/badge/SQLite-WAL-003B57?logo=sqlite" alt="SQLite">

</p>

---

## 📌 Project Overview

Data centres consume a large amount of electricity to operate servers, storage systems, networking equipment, cooling systems, UPS, and other infrastructure.

The **Cloud-Based Data Centre Power Consumption and Efficiency Analyzer** is a web-based application designed to calculate and analyze data centre energy efficiency using standard industry metrics.

The application helps users understand how efficiently a data centre uses electricity, identify infrastructure overhead, and compare different facility configurations.

It uses a high-precision calculation engine, a REST API, and an interactive React dashboard to provide accurate and transparent power analysis.

## 🎯 Project Objectives

- Calculate data centre energy efficiency using standard metrics.
- Separate IT equipment power from facility infrastructure power.
- Analyze cooling and other facility power consumption.
- Compare multiple data centre configurations.
- Store and retrieve previous calculation results.
- Provide meaningful efficiency insights and recommendations.
- Build a secure, scalable, and production-oriented web application.

## ✨ Key Features

### 🔹 Power Consumption Calculator

- Supports W, kW, and MW.
- Accepts direct IT equipment power or a breakdown of:
  - Servers
  - Storage
  - Networking
- Calculates other facility power automatically.
- Provides live calculation preview.
- Includes reference examples and input validation.

### 🔹 Energy Efficiency Analysis

- Calculates Power Usage Effectiveness (PUE).
- Calculates Data Centre Infrastructure Efficiency (DCiE).
- Displays IT, cooling, and other facility power.
- Shows percentage power distribution.
- Classifies efficiency into different tiers.
- Provides automated efficiency recommendations.

### 🔹 Configuration Comparison

- Compare two data centre configurations through the dashboard.
- Identify the more efficient configuration.
- Detect identical efficiency results.
- Analyze PUE and DCiE differences.
- Compare facility power consumption when IT loads are equal.
- Visualize results using interactive charts.

### 🔹 Configuration History

- Save calculation results in SQLite.
- View saved configurations.
- Reload previous configurations.
- Load saved configurations into comparison slots.
- Delete saved records with confirmation.
- Supports pagination.

### 🔹 Health Monitoring

- Application liveness and readiness checks.
- Dashboard service status indicator.
- Automatic health polling.
- Request ID tracking.
- Error handling and recovery.

### 🔹 Security and Reliability

- API-key authentication.
- Strict input validation.
- Request body size limits.
- Security headers and Content Security Policy.
- Optional rate limiting.
- SQLite WAL-mode persistence.
- Automated testing and quality checks.

## 🛠️ Technology Stack

| Category | Technologies |
|---|---|
| Backend | Python, FastAPI, Uvicorn |
| Validation | Pydantic v2, pydantic-settings |
| Frontend | React 19, TypeScript |
| Build Tool | Vite 6 |
| Styling | Tailwind CSS v4 |
| State Management | TanStack Query v5 |
| Form Validation | React Hook Form, Zod |
| Calculations | Python Decimal, decimal.js |
| Database | SQLite |
| Visualization | Chart.js |
| Testing | pytest, Vitest, Playwright |
| Deployment | Linux, systemd, Nginx |
| CI/CD | GitHub Actions |

## 🏗️ System Architecture

The application follows a **modular monolith architecture** with clearly separated layers.

```mermaid
flowchart TD
    A[User / Browser] --> B[Nginx Reverse Proxy]
    B --> C[FastAPI Application]
    C --> D[Security Middleware]
    D --> E[REST API]
    D --> F[React Dashboard]

    E --> G[Pydantic Validation]
    G --> H[Application Services]
    H --> I[Decimal Calculation Engine]
    H --> J[Repository Layer]
    J --> K[(SQLite Database)]
```

### Architecture Layers

- **Presentation Layer:** React dashboard and interactive visualizations.
- **API Layer:** FastAPI routes, authentication, and validation.
- **Service Layer:** Calculation orchestration and business logic.
- **Domain Layer:** Pure Decimal-based power calculations.
- **Repository Layer:** SQLite persistence and database operations.

## 📊 PUE and DCiE Calculation

### 1. Power Usage Effectiveness (PUE)

PUE measures the total energy consumed by a data centre compared to the energy used by IT equipment.

\[
PUE = \frac{Total\ Facility\ Power}{IT\ Equipment\ Power}
\]

The theoretical ideal PUE is **1.00**.

### 2. Data Centre Infrastructure Efficiency (DCiE)

DCiE represents the percentage of total facility power consumed by IT equipment.

\[
DCiE = \frac{IT\ Equipment\ Power}{Total\ Facility\ Power} \times 100
\]

### 3. Other Facility Power

Other facility power represents the remaining power consumed by infrastructure apart from IT equipment and cooling.

\[
Other = Total - IT - Cooling
\]

### Efficiency Classification

| PUE | Efficiency |
|---|---|
| 1.00 | Theoretical Ideal |
| 1.00–1.20 | Very Efficient |
| 1.20–1.50 | Efficient |
| 1.50–2.00 | Moderate |
| Above 2.00 | Inefficient |

The application uses unrounded PUE values for efficiency classification.

## 📁 Project Structure

```text
data-centre-efficiency-analyzer/
│
├── app/
│   ├── api/              # FastAPI routes and middleware
│   ├── core/             # Calculation engine
│   ├── services/         # Business logic
│   ├── repository/        # SQLite repository and migrations
│   ├── schemas/           # Pydantic schemas
│   ├── static/dist/       # Frontend production build
│   └── templates/          # HTML templates
│
├── frontend/
│   ├── src/
│   │   ├── components/    # Reusable UI components
│   │   ├── features/      # Calculator, comparison, history
│   │   ├── hooks/         # Custom React hooks
│   │   ├── lib/           # API client and utilities
│   │   └── styles/         # CSS and design tokens
│   └── tests/              # Frontend tests
│
├── tests/                  # Backend tests
├── deploy/                 # Deployment configuration
├── docs/                   # Documentation
├── .env.example
├── pyproject.toml
├── requirements.lock
├── requirements-dev.lock
└── run.py
```

## 🚀 Installation and Setup

### Prerequisites

Install the following before running the project:

- Python 3.12+
- Node.js 22+
- npm
- Git

### Step 1: Clone the Repository

```bash
git clone <your-repository-url>
cd data-centre-efficiency-analyzer
```

### Step 2: Create Python Virtual Environment

```bash
python -m venv .venv
```

Activate the environment.

**Windows:**

```powershell
.venv\Scripts\Activate.ps1
```

**Linux / macOS:**

```bash
source .venv/bin/activate
```

### Step 3: Install Backend Dependencies

```bash
python -m pip install --upgrade pip
pip install -r requirements-dev.lock
```

### Step 4: Configure Environment

Copy the environment template.

**Windows:**

```powershell
Copy-Item .env.example .env
```

**Linux / macOS:**

```bash
cp .env.example .env
```

### Step 5: Install Frontend Dependencies

```bash
cd frontend
npm ci
```

### Step 6: Build the Frontend

```bash
npm run build
```

Return to the project root.

```bash
cd ..
```

## ▶️ Running the Application

Start the FastAPI backend:

```bash
python run.py
```

Open the application in your browser:

**Dashboard:** http://127.0.0.1:8000

**API Documentation:** http://127.0.0.1:8000/docs

The API documentation is available in development mode when enabled.

## 🔌 API Endpoints

Base URL:

```text
/api/v1
```

| Method | Endpoint | Description |
|---|---|---|
| POST | `/calculate` | Calculate power efficiency |
| POST | `/compare` | Compare configurations |
| GET | `/configurations` | View saved configurations |
| GET | `/configurations/{config_id}` | Get a saved configuration |
| POST | `/configurations` | Save a configuration |
| DELETE | `/configurations/{config_id}` | Delete a configuration |

### Health Endpoints

| Endpoint | Description |
|---|---|
| `/health/live` | Check application liveness |
| `/health/ready` | Check application readiness |
| `/health` | Readiness endpoint alias |

## 🧪 Testing

### Backend Testing

```bash
pytest --cov=app --cov-report=term-missing
```

### Frontend Testing

```bash
cd frontend
npm run test
```

### Type Checking

```bash
npm run typecheck
```

### Code Quality

Backend:

```bash
ruff check .
mypy app
```

Frontend:

```bash
npm run lint
npm run format:check
```

### End-to-End Testing

```bash
npm run test:e2e
```

## 🔐 Security

The application includes:

- API-key authentication.
- Constant-time API-key comparison.
- Strict Content Security Policy.
- SHA-384 Subresource Integrity.
- Request body size limits.
- Host header validation.
- Optional rate limiting.
- Secure environment-based configuration.
- Production API documentation disabled by default.

Sensitive configuration values must be stored in environment variables and must never be committed to GitHub.

## 🌐 Production Deployment

The application supports Linux deployment using:

- **Nginx** for reverse proxy and HTTPS.
- **systemd** for service management.
- **Uvicorn** for the FastAPI application.
- **SQLite WAL** for persistent configuration history.

Deployment configuration files are available in the `deploy/` directory.

For detailed deployment instructions, refer to:

```text
docs/deployment.md
```

## ⚠️ Known Limitations

- The comparison dashboard currently supports two configuration slots.
- SQLite is designed for single-node deployment.
- CSV, JSON, and PDF report export is not currently implemented.
- Multi-instance deployment requires an external database adapter.
- Frontend navigation currently uses application tab state.

## 🔮 Future Enhancements

- PostgreSQL database support.
- Dynamic comparison of up to 20 configurations.
- CSV, JSON, and PDF report generation.
- Advanced energy consumption forecasting.
- Real-time power monitoring integration.
- Cloud infrastructure integration.
- Machine learning-based efficiency recommendations.

<p align="center">
  <strong>Built with Python, FastAPI, React, and a focus on energy efficiency.</strong>
</p>
