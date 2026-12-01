#!/usr/bin/env bash
# Sets up (or resets) the whole Data Wizard project for local development.
#
#   ./setup.sh          run every setup step, in dependency order
#   ./setup.sh --list   print the setup steps
#
# Each component's setup script runs in order. Re-running resets local state:
# the database step recreates its container and discards data changes.
# To start everything afterwards, run ./start.sh.
#
# KEEP STEPS CURRENT: every scripts/dev/**/setup.sh must appear in STEPS.
# The script refuses to run if one is missing, so a new component can't be
# forgotten. Order: databases, then backend services, then frontend.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# shellcheck source=scripts/dev/lib/check-listed.sh
source "$ROOT_DIR/scripts/dev/lib/check-listed.sh"

# Ordered setup steps, as paths relative to the repo root.
STEPS=(
  "scripts/dev/git/setup.sh"         # Git hooks: pre-commit checks (core.hooksPath = .githooks)
  "scripts/dev/databases/setup.sh"   # Postgres container: data-wizard + demo-warehouse
  "scripts/dev/services/users/setup.sh" # Users service dependencies and .env
  "scripts/dev/services/warehouse/setup.sh" # Warehouse service dependencies and .env
  "scripts/dev/services/agent/setup.sh" # Agent service dependencies and .env
  "scripts/dev/services/data-quality/setup.sh" # Data quality service dependencies and .env
  "scripts/dev/services/transform/setup.sh" # Transform service dependencies and .env
  "scripts/dev/frontend/setup.sh"    # data-wizard/app dependencies and .env
)

# Prints an error and exits.
die() {
  echo "Error: $*" >&2
  exit 1
}

# Prints usage.
usage() {
  sed -n '4,5p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

# Runs every setup step in order, stopping at the first failure.
run_setup() {
  local total=${#STEPS[@]} i step
  for i in "${!STEPS[@]}"; do
    step="${STEPS[$i]}"
    echo
    echo "==> [$((i + 1))/$total] $step"
    bash "$ROOT_DIR/$step" || die "setup failed at $step. Fix the error above and re-run ./setup.sh."
  done
  echo
  echo "Setup complete. Start everything with ./start.sh."
}

# --- Main ----------------------------------------------------------------------

case "${1:-}" in
  "")
    check_listed setup.sh STEPS setup.sh "${STEPS[@]}"
    run_setup
    ;;
  --list)
    check_listed setup.sh STEPS setup.sh "${STEPS[@]}"
    echo "Setup steps:"
    printf '  %s\n' "${STEPS[@]}"
    ;;
  -h | --help)
    usage
    ;;
  *)
    usage >&2
    die "unknown option: $1"
    ;;
esac
