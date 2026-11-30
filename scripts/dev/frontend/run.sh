#!/usr/bin/env bash
# Starts the frontend dev server with hot reload. Reads data-wizard/app/.env,
# creating it from .env.example first if it is missing.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/../../../data-wizard/app" && pwd)"
# shellcheck source=../lib/env.sh
source "$SCRIPT_DIR/../lib/env.sh"

if [[ ! -d "$APP_DIR/node_modules" ]]; then
  echo "Dependencies missing. Run scripts/dev/frontend/setup.sh first." >&2
  exit 1
fi

ensure_env_file "$APP_DIR"

cd "$APP_DIR"
exec bun run dev
