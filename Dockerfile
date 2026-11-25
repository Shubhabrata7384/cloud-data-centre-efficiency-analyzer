# Stage 1: Build the React 19 + TypeScript + Vite 6 + Tailwind v4 SPA bundle
FROM node:22-alpine AS frontend

WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

# Stage 2: Hardened Python FastAPI runtime serving API + prebuilt static SPA assets
FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HOST=0.0.0.0 \
    PORT=8000 \
    DATABASE_PATH=/app/data/configurations.db

WORKDIR /app

# Create non-root user and persistent data directory
RUN groupadd --system appuser \
    && useradd --system --gid appuser --home-dir /app --shell /usr/sbin/nologin appuser \
    && mkdir -p /app/data \
    && chown -R appuser:appuser /app

# Install Python runtime dependencies strictly from committed lockfile
COPY requirements.lock /app/requirements.lock
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r /app/requirements.lock

# Copy application source (including app/templates/index.html) and prebuilt frontend dist assets
COPY app /app/app
COPY --from=frontend /app/app/static/dist /app/app/static/dist
COPY run.py /app/run.py
RUN chown -R appuser:appuser /app

USER appuser

EXPOSE 8000

VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "import os, urllib.request; port = os.environ.get('PORT', '8000'); urllib.request.urlopen(f'http://127.0.0.1:{port}/health/live', timeout=3)" || exit 1

CMD ["sh", "-c", "uvicorn app.main:app --host ${HOST} --port ${PORT} --workers 1 --log-level ${LOG_LEVEL:-info} --proxy-headers --forwarded-allow-ips=${TRUSTED_PROXIES:-127.0.0.1}"]
