#!/usr/bin/env bash
# Starts the transform service with hot reload. Reads
# data-wizard/services/transform/.env (created from .env.example first if
# missing). Needs the data-wizard database and the users, warehouse, data
# quality, and agent services running. NOT A SECURE SERVICE: local development only.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_DIR="$(cd "$SCRIPT_DIR/../../../../data-wizard/services/transform" && pwd)"
# shellcheck source=../../lib/env.sh
source "$SCRIPT_DIR/../../lib/env.sh"

if [[ ! -d "$SERVICE_DIR/node_modules" ]]; then
  echo "Dependencies missing. Run scripts/dev/services/transform/setup.sh first." >&2
  exit 1
fi

ensure_env_file "$SERVICE_DIR"

cd "$SERVICE_DIR"
exec bun run dev
