# Production & AWS EC2 Deployment Guide

This guide covers deploying the hardened **Cloud-Based Data Centre Power Consumption and Efficiency Analyzer** using Docker or a single AWS EC2 Ubuntu instance (`systemd` + Nginx HTTPS + SQLite WAL backups).

---

## 1. Environment Variables & Production Security Invariants

Copy `.env.example` to `.env` (never commit `.env` to Git):

| Variable | Production Default / Example | Purpose |
|---|---|---|
| `APP_ENV` | `production` | Enables JSON logs, disables `/docs` by default, enables history auth |
| `HOST` | `127.0.0.1` | Bind loopback behind Nginx (`0.0.0.0` inside Docker) |
| `PORT` | `8000` | Validated `1..65535` |
| `LOG_LEVEL` | `info` | Honored by app loggers and systemd `ExecStart` |
| `LOG_FORMAT` | `auto` (`json` in prod) | Structured single-line JSON logs with `request_id` |
| `ENABLE_HISTORY_DB` | `true` | Optional SQLite history persistence |
| `DATABASE_PATH` | `data/configurations.db` | Local SQLite DB file path |
| `API_KEYS` | *(secret keys)* | Comma-separated API keys (**required** at startup in production) |
| `READONLY_API_KEYS` | *(optional)* | Read-only keys permitted for `GET` history but denied (`403`) on writes |
| `REQUIRE_AUTH_FOR_COMPUTE` | `false` | Set `true` to also require API keys on `/api/v1/calculate` & `/compare` |
| `ALLOWED_HOSTS` | `your-domain.example,127.0.0.1` | Host allowlist enforced by `TrustedHostMiddleware` |
| `TRUSTED_PROXIES` | `127.0.0.1` | Proxy IPs trusted for `X-Forwarded-Proto` / `X-Forwarded-For` |
| `ENABLE_DOCS` | `false` | `/docs`, `/redoc`, `/openapi.json` return `404` unless set `true` |
| `ENABLE_SPA` | `true` | Serves the React SPA HTML shell on frontend routes |
| `SERVE_SPA_AT_ROOT` | `true` | Serves SPA at `/`, `/compare`, `/history`, `/settings` (`false` routes preview at `/app`) |
| `MAX_BODY_BYTES` | `65536` | 64 KiB body cap enforced in ASGI + Nginx |

---

## 2. Authentication Architecture (D-4 Resolution)

- **Programmatic API Clients:** Authenticate against `/api/v1/configurations*` (and compute endpoints if enabled) using `X-API-Key: <key>` or `Authorization: Bearer <key>`.
- **Browser Dashboard (`GET /`):** Backend keys are **never** embedded in HTML, templates, JS, or browser storage (`localStorage`/`sessionStorage`/cookies). In production, the dashboard detects `data-history-auth-required="true"` and keeps calculation and comparison tools available while protecting history routes with an optional **Unlock with Session API Key** modal (`X-API-Key` held solely in volatile React memory, cleared on refresh/lock, with automatic read-only mode on HTTP `403`). Protect public dashboard access at the Nginx edge using HTTP Basic Auth (`htpasswd -c /etc/nginx/.htpasswd admin` and uncommenting `auth_basic` in [deploy/nginx-data-centre-analyzer.conf](../deploy/nginx-data-centre-analyzer.conf)).

---

## 3. EC2 Security Groups (Least-Privilege Firewall)

| Rule | Protocol | Port | Source | Purpose |
|---|---|---|---|---|
| **SSH** | TCP | `22` | `My IP` (or omit & use AWS SSM) | Admin access only |
| **HTTPS** | TCP | `443` | `0.0.0.0/0` | TLS traffic to Nginx (or ALB + ACM) |
| **HTTP** | TCP | `80` | `0.0.0.0/0` | Redirects permanently (`301`) to HTTPS + ACME challenges |

Do **not** expose Uvicorn port `8000` publicly when Nginx is active.

---

## 4. Bare-Metal Ubuntu EC2 Installation (`systemd` + Nginx HTTPS)

### 1. Build Static Frontend & Install Locked Backend Dependencies
```bash
# Build frontend static bundle once (or build via multi-stage Dockerfile)
(cd frontend && npm ci && npm run build)

python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.lock
```

### 2. Configure `.env` & Install `systemd` Unit
```bash
cp .env.example .env
# Edit .env: set APP_ENV=production, API_KEYS=..., ALLOWED_HOSTS=your-domain.example,127.0.0.1
sudo cp deploy/data-centre-analyzer.service /etc/systemd/system/data-centre-analyzer.service
sudo systemctl daemon-reload
sudo systemctl enable --now data-centre-analyzer
sudo systemctl status data-centre-analyzer
```
`EnvironmentFile=-.../.env` allows safe startup with fallback defaults if `.env` is managed via another mechanism; `--workers 1` avoids SQLite write contention.

### 3. Configure Nginx HTTPS (Let's Encrypt or ALB/ACM)
```bash
sudo apt install -y nginx certbot python3-certbot-nginx apache2-utils
sudo cp deploy/nginx-data-centre-analyzer.conf /etc/nginx/sites-available/data-centre-analyzer
# Replace YOUR_DOMAIN with your domain name
sudo ln -sf /etc/nginx/sites-available/data-centre-analyzer /etc/nginx/sites-enabled/data-centre-analyzer
sudo rm -f /etc/nginx/sites-enabled/default
sudo certbot --nginx -d YOUR_DOMAIN
sudo nginx -t && sudo systemctl reload nginx
```
If terminating TLS on an **AWS Application Load Balancer (ALB)** with **AWS Certificate Manager (ACM)** instead of Let's Encrypt on EC2, configure the ALB Target Group health check to `GET /health/ready` (`200 OK` expected, `503` on read-only/unavailable DB) and forward HTTP to Nginx/Uvicorn over the private VPC subnet.

---

## 5. Docker Deployment (Single-Node SQLite)

```bash
docker compose up --build -d
curl -fsS http://127.0.0.1:8000/health/live
curl -fsS http://127.0.0.1:8000/health/ready
```
`docker-compose.yml` mounts the named `sqlite_data` volume at `/app/data` so configuration history survives container rebuilds.

---

## 6. SQLite Backups, S3 Archival & Restoration

### Automated Online Backup & S3 Upload
[deploy/backup-sqlite.sh](../deploy/backup-sqlite.sh) uses Python's `sqlite3.Connection.backup()` (`app.repository.backup`) to safely snapshot WAL-mode SQLite databases without locking live readers and verifies `PRAGMA integrity_check`:

```bash
# Manual backup
.venv/bin/python -m app.repository.backup backup \
  --source data/configurations.db \
  --dest data/backups/configurations.$(date -u +%Y%m%dT%H%M%SZ).bak.db

# Nightly cron example (02:15 UTC) uploading encrypted backups to S3 via EC2 IAM Instance Profile
15 2 * * * S3_BUCKET=s3://your-backup-bucket/data-centre-analyzer /home/ubuntu/data-centre-efficiency-analyzer/deploy/backup-sqlite.sh >> /var/log/dca-backup.log 2>&1
```
Supplement S3 backups with scheduled **AWS EBS snapshots** of the EC2 volume for full-disk recovery.

### Database Restoration
```bash
sudo systemctl stop data-centre-analyzer
.venv/bin/python -m app.repository.backup restore \
  --backup data/backups/configurations.20261125T021500Z.bak.db \
  --target data/configurations.db
sudo systemctl start data-centre-analyzer
curl -fsS http://127.0.0.1:8000/health/ready
```

---

## 7. Health Check Probes

- `GET /health/live` -> `200 {"status": "alive", ...}` (process liveness)
- `GET /health/ready` & `GET /health` -> `200` when DB is disabled or passes a genuine SQLite write probe (`BEGIN IMMEDIATE; DELETE FROM configurations WHERE id = -1; ROLLBACK;`), or `503` when DB is read-only/unavailable.
