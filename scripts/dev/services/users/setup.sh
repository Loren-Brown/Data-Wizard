#!/usr/bin/env bash
# Sets up the users service (data-wizard/services/users): checks for Bun,
# creates .env from .env.example if missing, and installs dependencies.
# Safe to re-run. The service also needs the data-wizard database:
# run scripts/dev/databases/setup.sh first (root SETUP.sh does this).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_DIR="$(cd "$SCRIPT_DIR/../../../../data-wizard/services/users" && pwd)"
# shellcheck source=../../lib/env.sh
source "$SCRIPT_DIR/../../lib/env.sh"

if ! command -v bun >/dev/null 2>&1; then
  echo "Bun is required: https://bun.sh" >&2
  exit 1
fi

ensure_env_file "$SERVICE_DIR"

cd "$SERVICE_DIR"
bun install --frozen-lockfile
echo "Users service setup complete."
