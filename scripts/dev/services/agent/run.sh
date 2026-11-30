#!/usr/bin/env bash
# Starts the agent service with hot reload. Reads data-wizard/services/agent/.env
# (created from .env.example first if missing). Needs the users service
# (scripts/dev/services/users/run.sh) and the warehouse service
# (scripts/dev/services/warehouse/run.sh) running.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_DIR="$(cd "$SCRIPT_DIR/../../../../data-wizard/services/agent" && pwd)"
# shellcheck source=../../lib/env.sh
source "$SCRIPT_DIR/../../lib/env.sh"

if [[ ! -d "$SERVICE_DIR/node_modules" ]]; then
  echo "Dependencies missing. Run scripts/dev/services/agent/setup.sh first." >&2
  exit 1
fi

ensure_env_file "$SERVICE_DIR"

cd "$SERVICE_DIR"
exec bun run dev
