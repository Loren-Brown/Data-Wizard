#!/usr/bin/env bash
# Installs frontend dependencies and creates a local .env from the example.
# Safe to re-run: keeps an existing .env and reinstalls from the lockfile.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/../../../data-wizard/app" && pwd)"
# shellcheck source=../lib/env.sh
source "$SCRIPT_DIR/../lib/env.sh"

if ! command -v bun >/dev/null 2>&1; then
  echo "Bun is required: https://bun.sh" >&2
  exit 1
fi

ensure_env_file "$APP_DIR"

cd "$APP_DIR"
bun install --frozen-lockfile
echo "Frontend setup complete."
