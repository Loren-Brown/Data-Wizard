#!/usr/bin/env bash
# Sets up the transform service (data-wizard/services/transform): checks for Bun,
# creates .env from .env.example if missing, and installs dependencies.
# Safe to re-run. At runtime the service also needs the data-wizard database
# (with the transform tables) and the users, warehouse, data quality, and agent services.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_DIR="$(cd "$SCRIPT_DIR/../../../../data-wizard/services/transform" && pwd)"
# shellcheck source=../../lib/env.sh
source "$SCRIPT_DIR/../../lib/env.sh"

if ! command -v bun >/dev/null 2>&1; then
  echo "Bun is required: https://bun.sh" >&2
  exit 1
fi

ensure_env_file "$SERVICE_DIR"

cd "$SERVICE_DIR"
bun install --frozen-lockfile
echo "Transform service setup complete."
