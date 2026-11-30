#!/usr/bin/env bash
# Sets up the whole Data Wizard project for local development by running each
# component's setup script in dependency order.
#
#   ./SETUP.sh          run every step
#   ./SETUP.sh --list   print the steps without running them
#
# Re-running resets local state. In particular, the database step recreates
# its container and discards data changes.
#
# KEEP THIS LIST CURRENT: every scripts/dev/**/setup.sh must appear in STEPS
# below. The script refuses to run if one is missing, so a new service's setup
# can't be forgotten. Order: databases, then backend services, then frontend.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Ordered setup steps, as paths relative to the repo root.
STEPS=(
  "scripts/dev/databases/setup.sh"   # Postgres container: data-wizard + demo-warehouse
  "scripts/dev/services/users/setup.sh" # Users service dependencies and .env
  "scripts/dev/frontend/setup.sh"    # data-wizard/app dependencies and .env
)

# Fails if any setup.sh under scripts/dev is not listed in STEPS, or if a
# listed step does not exist.
check_steps_are_current() {
  local found step listed missing=()
  while IFS= read -r found; do
    listed=false
    for step in "${STEPS[@]}"; do
      [[ "$step" == "$found" ]] && listed=true
    done
    [[ "$listed" == true ]] || missing+=("$found")
  done < <(cd "$ROOT_DIR" && find scripts/dev -name setup.sh -type f | sort)

  if ((${#missing[@]} > 0)); then
    echo "Error: these setup scripts are not listed in STEPS in SETUP.sh:" >&2
    printf '  %s\n' "${missing[@]}" >&2
    echo "Add each one to STEPS in dependency order, then re-run." >&2
    exit 1
  fi
  for step in "${STEPS[@]}"; do
    [[ -f "$ROOT_DIR/$step" ]] || {
      echo "Error: SETUP.sh lists $step, but that file does not exist." >&2
      exit 1
    }
  done
}

check_steps_are_current

if [[ "${1:-}" == "--list" ]]; then
  printf '%s\n' "${STEPS[@]}"
  exit 0
fi

total=${#STEPS[@]}
for i in "${!STEPS[@]}"; do
  step="${STEPS[$i]}"
  echo
  echo "==> [$((i + 1))/$total] $step"
  bash "$ROOT_DIR/$step" || {
    echo "Error: setup failed at $step. Fix the error above and re-run ./SETUP.sh." >&2
    exit 1
  }
done

echo
echo "Setup complete. Start the services and the app:"
echo "  ./scripts/dev/services/users/run.sh"
echo "  ./scripts/dev/frontend/run.sh"
