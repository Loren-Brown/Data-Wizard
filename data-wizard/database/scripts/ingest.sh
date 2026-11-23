#!/usr/bin/env bash
# Load the CSV example datasets into raw_<dataset> tables, then apply committed typed schemas.
set -euo pipefail
DATABASE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$DATABASE_DIR/../scripts/lib.sh"

dw_require_bun
dw_detect_runtime
dw_ensure_runtime_ready
dw_load_env "$DATABASE_DIR"

cd "$DATABASE_DIR"
dw_log "Ingesting CSV datasets into raw tables"
bun run src/ingest.ts
"$DATABASE_DIR/scripts/apply-schemas.sh"
