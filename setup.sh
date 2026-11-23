#!/usr/bin/env bash
# Set up and run Data Wizard from scratch. Safe to re-run: it resets containers and data each time.
#
# Usage: ./setup.sh [--no-run]
#   --no-run  Do everything except start the app and services at the end.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DW="$ROOT/data-wizard"
source "$DW/scripts/lib.sh"

RUN_APP=1
for arg in "$@"; do
  case "$arg" in
    --no-run) RUN_APP=0 ;;
    *) dw_die "Unknown argument: $arg (supported: --no-run)" ;;
  esac
done

dw_log "1/7 Checking prerequisites"
dw_require_bun
dw_detect_runtime
dw_ensure_runtime_ready
dw_log "Using bun $(bun --version) and $DW_RUNTIME"

dw_log "2/7 Ensuring .env files"
for dir in "$DW/app" "$DW/database" "$DW/trino" "$DW"/services/*; do
  dw_ensure_env "$dir"
done
if git -C "$ROOT" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git -C "$ROOT" config core.hooksPath .githooks
fi

dw_log "3/7 Ensuring network $DW_NETWORK"
dw_ensure_network

dw_log "4/7 Installing dependencies"
(cd "$DW" && bun install)

dw_log "5/7 Resetting database, ingesting datasets, and verifying access"
"$DW/database/scripts/reset.sh"
"$DW/database/scripts/ingest.sh"
"$DW/database/scripts/verify.sh"

dw_log "6/7 Resetting trino and running smoke test"
"$DW/trino/scripts/reset.sh"
"$DW/trino/scripts/smoke-test.sh"

dw_log "7/7 Build, lint, test"
(cd "$DW" && bun run build && bun run lint && bun run test)

if [ "$RUN_APP" -eq 0 ]; then
  dw_log "Setup complete (--no-run). Start everything with: cd data-wizard && bun run dev"
  exit 0
fi

dw_log "Starting app and services (Ctrl+C to stop)"
cat <<EOF
  App:           http://localhost:5173
  agent:         http://localhost:4001/health
  trino svc:     http://localhost:4002/health
  user:          http://localhost:4003/health
  warehouse svc: http://localhost:4004/health
  data-quality:  http://localhost:4005/health
  Trino UI:      http://localhost:8080
  Postgres:      localhost:5432, databases warehouse + users (see data-wizard/database/.env)
EOF
cd "$DW"
exec bun run dev
