# Viva Preparation & Project Report Guide

This guide summarizes core concepts, architecture explanations, likely university viva questions with model answers, and the recommended screenshot checklist for the **Cloud-Based Data Centre Power Consumption and Efficiency Analyzer**.

---

## 1. Core Concepts Explained Simply

### Power Usage Effectiveness (PUE)
$$\text{PUE} = \frac{\text{Total Facility Power}}{\text{IT Equipment Power}}$$
- Introduced by The Green Grid to measure how efficiently a data centre delivers electricity to computing equipment.
- **Theoretical Ideal = 1.00:** Every watt entering the facility goes exclusively to IT equipment (servers, storage, networking) with zero cooling, lighting, or power-conversion loss. Real facilities always have $\text{PUE} > 1.00$.
- **Why lower is better:** A PUE of `1.60` means for every `1.00 kW` used by IT equipment, an extra `0.60 kW` is spent on cooling and facility overhead (`1.60 kW` total).

### Data Centre Infrastructure Efficiency (DCiE)
$$\text{DCiE (\%)} = \left(\frac{\text{IT Equipment Power}}{\text{Total Facility Power}}\right) \times 100$$
- Expresses the exact percentage of total facility electricity that reaches IT equipment.
- Mathematically the inverse of PUE expressed as a percentage: $\text{DCiE} = \frac{100}{\text{PUE}}$.
- **Higher DCiE is better:** For `IT = 500 kW` and `Total = 800 kW`, $\text{PUE} = 1.60$ and $\text{DCiE} = 62.5\%$.

### Other Facility Power
$$\text{Other Facility Power} = \text{Total Facility Power} - \text{IT Equipment Power} - \text{Cooling Power}$$
- Captures all remaining non-IT electrical consumption (such as UPS/PDU conversion losses, switchgear, lighting, and auxiliary equipment) without double-counting IT or cooling loads.

### Overall Application Workflow
1. User enters power values (Servers + Storage + Networking, or direct IT Power; Cooling Power; Total Facility Power) in a consistent unit (`kW`, `MW`, or `W`).
2. Frontend validates numbers client-side and sends JSON via `fetch()` to `POST /api/calculate`.
3. FastAPI validates payloads via **Pydantic** (`app/schemas.py`), invokes exact `Decimal` math (`app/core/calculations.py`), and generates rule-based advice (`app/services/recommendations.py`).
4. Dashboard KPI cards, plain-English interpretations, recommendations, and **Chart.js** charts update dynamically.
5. Users can compare configurations via `POST /api/compare` and optionally save/reload/delete records in **SQLite** via `/api/configurations`.

---

## 2. Important Viva Questions & Answers

### Q1. Why did you build both PUE and DCiE calculators when one is the reciprocal of the other?
**Answer:** PUE is standard among facilities engineers (`1.00` ideal ratio), whereas DCiE expresses the same relationship as an intuitive `0%–100%` percentage (`62.5%` of total electricity reaching IT). Showing both side by side makes efficiency immediately clear to technical and non-technical stakeholders alike.

### Q2. Why is a PUE below 1.00 impossible in this system?
**Answer:** Total Facility Power includes IT Equipment Power plus Cooling and Other Facility Power ($\text{Total} \ge \text{IT} + \text{Cooling}$ with $\text{Cooling} \ge 0$ and $\text{IT} > 0$). Therefore $\text{Total} \ge \text{IT}$, which guarantees $\text{PUE} \ge 1.00$ and $\text{DCiE} \le 100\%$. Our backend enforces this rule before dividing.

### Q3. Why can users not type PUE or DCiE manually into the calculator or API?
**Answer:** Allowing manual entry would break mathematical consistency and permit physically impossible states. Our Pydantic schemas use `extra="forbid"` to reject manual `pue`/`dcie` overrides and compute them strictly server-side from validated power measurements.

### Q4. Why did you use Python's `Decimal` module instead of standard floating-point (`float`) arithmetic?
**Answer:** Standard IEEE-754 floats suffer from binary representation rounding errors (for instance, `0.1 + 0.2 = 0.30000000000000004`, which would falsely fail `Total >= IT + Cooling` on `0.3 MW` total and produce `-0.0` for Other Facility Power). Using `Decimal(str(...))` guarantees exact subtraction and rounding.

### Q5. Why did you choose FastAPI for the backend?
**Answer:** FastAPI is lightweight, fast, beginner-readable, enforces strict input validation via Pydantic type annotations, separates routes cleanly via `APIRouter`, and automatically generates interactive **OpenAPI / Swagger UI** documentation at `/docs` for testing and viva demonstration.

### Q6. How do the frontend and backend communicate?
**Answer:** The HTML/JavaScript frontend uses the browser **Fetch API** (`app/static/js/api.js`) to exchange JSON payloads with FastAPI REST endpoints (`/api/calculate`, `/api/compare`, `/api/configurations`, `/health`). FastAPI returns structured JSON (`200 OK`, `201 Created`, `404 Not Found`, `422 Unprocessable Entity`) rather than reloading the entire page.

### Q7. How does Chart.js visualize the analytics dynamically?
**Answer:** `app/static/js/charts.js` manages four Chart.js instances (`IT vs. Cooling`, `Facility Power Distribution`, `PUE Comparison`, and `DCiE Comparison`). Whenever the user calculates new inputs or adds/removes configurations, `charts.js` updates/rebuilds those canvases with exact units, percentage labels, and tier-colored bars. Chart.js is stored locally in `app/static/assets/chart.umd.min.js` so it works reliably even offline.

### Q8. How does the rule-based recommendation system work without machine learning?
**Answer:** `app/services/recommendations.py` evaluates deterministic rules strictly against observed inputs and calculated metrics—such as flagging high cooling share ($\ge 30\%$), elevated non-IT other overhead ($\ge 15\%$), dominant IT subsystem share when breakdown inputs are given, and quantifying exact PUE/kW improvements between compared configurations. It never invents uncollected attributes.

### Q9. Why did you use SQLite instead of PostgreSQL/MySQL, and why make it optional?
**Answer:** For an academic coursework application, Python's built-in `sqlite3` requires zero external database server, zero paid AWS RDS costs, and zero C-extension dependencies. Setting `ENABLE_HISTORY_DB=false` cleanly disables persistence while keeping calculation and comparison features 100% functional.

### Q10. How do you validate both on the frontend and backend?
**Answer:** Frontend JavaScript gives instant feedback (preventing empty, negative, `NaN`, or `Total < IT + Cooling` submissions), while backend Pydantic schemas (`app/schemas.py`) re-validate every request independently so malformed API calls via `curl` or Swagger UI cannot bypass rules.

### Q11. Why run Uvicorn on `0.0.0.0` on AWS EC2 instead of `127.0.0.1`?
**Answer:** `127.0.0.1` (loopback) only accepts connections from inside the machine itself. Binding to `0.0.0.0` allows Uvicorn to accept incoming HTTP traffic arriving on the EC2 instance's network interface via its Public IPv4 address (filtered by the EC2 Security Group).

### Q12. How do you keep the application running on AWS EC2 after closing SSH?
**Answer:** We configure a `systemd` unit ([deploy/data-centre-analyzer.service](../deploy/data-centre-analyzer.service)) that runs Uvicorn in the background, reads environment variables from `.env`, starts automatically on boot, and restarts if the process exits.

### Q13. How did you verify application correctness?
**Answer:** We wrote automated tests in `tests/` (`test_calculations.py`, `test_validation.py`, `test_api.py`) using `pytest` and `TestClient`, covering the `500 / 200 / 800` reference example, edge cases, invalid payloads, SQLite CRUD, and disabled-DB mode, and verified the live browser dashboard on both desktop (`1280×800`) and mobile (`390×844`) viewports.

---

## 3. Project Report Screenshot Checklist

Capture the following screenshots from `http://127.0.0.1:8000` (or `http://<EC2_PUBLIC_IP>:8000`) for your final academic project report:

1. **Dashboard Overview & Reference Example (`500 / 200 / 800 kW`):** Showing KPI cards (`PUE = 1.60`, `DCiE = 62.5%`, `Other = 100 kW`), green `API Healthy • SQLite Ready` pill, and PUE/DCiE explanation cards.
2. **Power Consumption Calculator (Breakdown Mode):** Showing Servers (`350`), Storage (`100`), Networking (`50`), live IT total (`500 kW`), Cooling (`200`), Total (`800`), and Rule-Based Recommendations below.
3. **Validation Error Handling:** Showing a clear inline red alert when entering `Total Facility Power < IT + Cooling` (e.g., `500 < 700`).
4. **Visual Analytics Charts (2×2 Grid):** Showing *IT Equipment vs. Cooling Power*, *Facility Power Distribution* doughnut, *PUE Comparison*, and *DCiE Comparison* charts.
5. **Multi-Configuration Comparison Table:** Showing Configuration A (*Traditional*), Configuration B (*Improved Cooling*), Configuration C (*Optimized*), plus an added Configuration D with the `Best` badge and summary banner.
6. **Saved Configuration History (SQLite):** Showing saved rows with *Load*, *Compare*, and *Delete* buttons.
7. **Swagger UI (`/docs`):** Showing interactive FastAPI endpoint documentation and a sample `POST /api/calculate` response.
8. **Responsive Mobile View (`~390px` width):** Demonstrating stacked KPI cards and properly scaled charts without horizontal overflow.
9. **Terminal Test Execution:** Showing `pytest -v` passing all 31 automated tests.
10. **AWS EC2 Deployment Verification *(if deployed)*:** Showing `systemctl status data-centre-analyzer` active and the live site accessed via EC2 Public IP.
