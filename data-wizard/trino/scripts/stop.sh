#!/usr/bin/env bash
# Stop the Trino container.
set -euo pipefail
TRINO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$TRINO_DIR/../scripts/lib.sh"

dw_detect_runtime
cd "$TRINO_DIR"
dw_compose down
