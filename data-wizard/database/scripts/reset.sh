#!/usr/bin/env bash
# Destroy the database container and its volume, then start fresh.
set -euo pipefail
DATABASE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$DATABASE_DIR/../scripts/lib.sh"

dw_detect_runtime
dw_ensure_runtime_ready
dw_ensure_env "$DATABASE_DIR"

cd "$DATABASE_DIR"
dw_log "Resetting database (down -v)"
dw_compose down -v --remove-orphans
"$DATABASE_DIR/scripts/start.sh"
