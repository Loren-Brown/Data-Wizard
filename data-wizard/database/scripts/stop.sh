#!/usr/bin/env bash
# Stop the database container, keeping its data volume.
set -euo pipefail
DATABASE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$DATABASE_DIR/../scripts/lib.sh"

dw_detect_runtime
cd "$DATABASE_DIR"
dw_compose down
