#!/usr/bin/env bash
# Destroy the Trino container (memory catalog contents are lost), then start fresh.
set -euo pipefail
TRINO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$TRINO_DIR/../scripts/lib.sh"

dw_detect_runtime
dw_ensure_runtime_ready
dw_ensure_env "$TRINO_DIR"

cd "$TRINO_DIR"
dw_log "Resetting trino (down -v)"
dw_compose down -v --remove-orphans
"$TRINO_DIR/scripts/start.sh"
