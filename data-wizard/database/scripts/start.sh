#!/usr/bin/env bash
# Start the database Postgres container and wait until it is healthy.
set -euo pipefail
DATABASE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$DATABASE_DIR/../scripts/lib.sh"

dw_detect_runtime
dw_ensure_runtime_ready
dw_ensure_env "$DATABASE_DIR"
dw_load_env "$DATABASE_DIR"
dw_ensure_network

cd "$DATABASE_DIR"
dw_compose up -d
dw_wait_for "database postgres" 90 \
  dw_compose exec -T postgres pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"
"$DATABASE_DIR/scripts/apply-users.sh"
