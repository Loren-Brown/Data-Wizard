#!/usr/bin/env bash
# Start the Trino container and wait until it reports healthy.
set -euo pipefail
TRINO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$TRINO_DIR/../scripts/lib.sh"

dw_detect_runtime
dw_ensure_runtime_ready
dw_ensure_env "$TRINO_DIR"
dw_ensure_network

cd "$TRINO_DIR"
dw_compose up -d
dw_wait_for "trino" 180 dw_compose exec -T trino /usr/lib/trino/bin/health-check
