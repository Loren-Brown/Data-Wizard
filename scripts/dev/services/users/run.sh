#!/usr/bin/env bash
# Starts the users service with hot reload. Reads data-wizard/services/users/.env
# (created from .env.example first if missing). Needs the data-wizard database
# running: scripts/dev/databases/setup.sh.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_DIR="$(cd "$SCRIPT_DIR/../../../../data-wizard/services/users" && pwd)"
# shellcheck source=../../lib/env.sh
source "$SCRIPT_DIR/../../lib/env.sh"

if [[ ! -d "$SERVICE_DIR/node_modules" ]]; then
  echo "Dependencies missing. Run scripts/dev/services/users/setup.sh first." >&2
  exit 1
fi

ensure_env_file "$SERVICE_DIR"

cd "$SERVICE_DIR"
exec bun run dev
