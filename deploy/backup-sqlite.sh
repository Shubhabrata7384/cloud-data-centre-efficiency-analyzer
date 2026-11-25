#!/usr/bin/env bash
# Nightly SQLite backup script using SQLite's online backup API and optional AWS S3 upload.
# Usage:
#   ./deploy/backup-sqlite.sh
# Optional environment variables:
#   APP_DIR=/home/ubuntu/data-centre-efficiency-analyzer
#   DB_PATH=/home/ubuntu/data-centre-efficiency-analyzer/data/configurations.db
#   BACKUP_DIR=/home/ubuntu/data-centre-efficiency-analyzer/data/backups
#   S3_BUCKET=s3://your-backup-bucket/data-centre-analyzer
#   RETENTION_DAYS=14

set -euo pipefail

APP_DIR="${APP_DIR:-/home/ubuntu/data-centre-efficiency-analyzer}"
DB_PATH="${DB_PATH:-${APP_DIR}/data/configurations.db}"
BACKUP_DIR="${BACKUP_DIR:-${APP_DIR}/data/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_FILE="${BACKUP_DIR}/configurations.${TIMESTAMP}.bak.db"

mkdir -p "${BACKUP_DIR}"

"${APP_DIR}/.venv/bin/python" -m app.repository.backup backup \
  --source "${DB_PATH}" \
  --dest "${BACKUP_FILE}"

if [[ -n "${S3_BUCKET:-}" ]]; then
  aws s3 cp "${BACKUP_FILE}" "${S3_BUCKET%/}/$(basename "${BACKUP_FILE}")" --sse AES256
fi

find "${BACKUP_DIR}" -maxdepth 1 -type f -name 'configurations.*.bak.db' -mtime +"${RETENTION_DAYS}" -delete
