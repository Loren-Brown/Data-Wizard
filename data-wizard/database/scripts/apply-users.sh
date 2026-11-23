#!/usr/bin/env bash
# Apply the users table schema and seed. Safe to re-run: ADD COLUMN IF NOT EXISTS and
# ON CONFLICT DO NOTHING. Called by start.sh so existing volumes pick up new columns.
set -euo pipefail
DATABASE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$DATABASE_DIR/../scripts/lib.sh"

dw_detect_runtime
dw_load_env "$DATABASE_DIR"
cd "$DATABASE_DIR"

dw_compose exec -T -e PGPASSWORD="$USERS_SVC_PASSWORD" postgres \
  psql -h localhost -U users_svc -d users -v ON_ERROR_STOP=1 \
  -f /opt/data-wizard/users/schema.sql \
  -f /opt/data-wizard/users/seed.sql >/dev/null

dw_log "Users schema and seed applied"
