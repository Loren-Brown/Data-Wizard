#!/usr/bin/env bash
# Sets up the whole Data Wizard project for local development, then starts it.
#
#   ./SETUP.sh               run every setup step, then start everything
#   ./SETUP.sh --no-start    run every setup step only
#   ./SETUP.sh --start-only  skip setup; just start everything
#   ./SETUP.sh --list        print the setup steps and start order
#
# Setup runs each component's setup script in dependency order. Re-running it
# resets local state: the database step recreates its container and discards
# data changes. Use --start-only to start again without a reset.
#
# Starting runs the backend services in the background (logs in .dev-logs/),
# waits for each health check, then runs the frontend in the foreground.
# Ctrl+C stops the frontend and every service this script started.
#
# KEEP THESE LISTS CURRENT: every scripts/dev/**/setup.sh must appear in STEPS
# and every scripts/dev/**/run.sh in SERVICES or FRONTEND_RUN. The script
# refuses to run if one is missing, so a new component can't be forgotten.
# Order: databases, then backend services, then frontend.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="$ROOT_DIR/.dev-logs"
# Seconds to wait for each service's health check after starting it.
HEALTH_TIMEOUT_SECONDS=30

# shellcheck source=scripts/dev/lib/env.sh
source "$ROOT_DIR/scripts/dev/lib/env.sh"

# Ordered setup steps, as paths relative to the repo root.
STEPS=(
  "scripts/dev/databases/setup.sh"   # Postgres container: data-wizard + demo-warehouse
  "scripts/dev/services/users/setup.sh" # Users service dependencies and .env
  "scripts/dev/services/warehouse/setup.sh" # Warehouse service dependencies and .env
  "scripts/dev/frontend/setup.sh"    # data-wizard/app dependencies and .env
)

# Backend services, started in this order in the background. Each entry is
#   "run script|service dir|host variable|port variable|health path"
# The host and port are read from the service's .env, then .env.example.
SERVICES=(
  "scripts/dev/services/users/run.sh|data-wizard/services/users|USERS_HOST|USERS_PORT|/users/health"
  "scripts/dev/services/warehouse/run.sh|data-wizard/services/warehouse|WAREHOUSE_HOST|WAREHOUSE_PORT|/warehouse/health"
)

# Started last, in the foreground.
FRONTEND_RUN="scripts/dev/frontend/run.sh"

# Prints an error and exits.
die() {
  echo "Error: $*" >&2
  exit 1
}

# Prints usage.
usage() {
  sed -n '4,7p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

# Fails if any script matching $1 under scripts/dev is not listed in the
# remaining arguments, or if a listed script does not exist.
#   $1  file name to look for (setup.sh or run.sh)
#   $2  list name for the error message
#   $@  listed paths, relative to the repo root
check_listed() {
  local name="$1" list="$2" found listed missing=()
  shift 2
  while IFS= read -r found; do
    listed=false
    for path in "$@"; do
      [[ "$path" == "$found" ]] && listed=true
    done
    [[ "$listed" == true ]] || missing+=("$found")
  done < <(cd "$ROOT_DIR" && find scripts/dev -name "$name" -type f | sort)

  if ((${#missing[@]} > 0)); then
    echo "Error: these scripts are not listed in $list in SETUP.sh:" >&2
    printf '  %s\n' "${missing[@]}" >&2
    echo "Add each one to $list in dependency order, then re-run." >&2
    exit 1
  fi
  for path in "$@"; do
    [[ -f "$ROOT_DIR/$path" ]] || die "SETUP.sh lists $path, but that file does not exist."
  done
}

# Prints the run script of every SERVICES entry.
service_run_scripts() {
  local entry
  for entry in "${SERVICES[@]}"; do
    echo "${entry%%|*}"
  done
}

# Checks STEPS, SERVICES, and FRONTEND_RUN against the scripts on disk.
check_lists_are_current() {
  check_listed setup.sh STEPS "${STEPS[@]}"
  local runs=()
  while IFS= read -r run; do runs+=("$run"); done < <(service_run_scripts)
  check_listed run.sh "SERVICES or FRONTEND_RUN" "${runs[@]}" "$FRONTEND_RUN"
}

# Runs every setup step in order, stopping at the first failure.
run_setup() {
  local total=${#STEPS[@]} i step
  for i in "${!STEPS[@]}"; do
    step="${STEPS[$i]}"
    echo
    echo "==> [$((i + 1))/$total] $step"
    bash "$ROOT_DIR/$step" || die "setup failed at $step. Fix the error above and re-run ./SETUP.sh."
  done
  echo
  echo "Setup complete."
}

# Prints a service's health URL, from its .env (then .env.example).
#   $1 service dir, $2 host variable, $3 port variable, $4 health path
health_url() {
  (
    load_env_files "$ROOT_DIR/$1/.env" "$ROOT_DIR/$1/.env.example"
    echo "http://${!2}:${!3}$4"
  )
}

# Prints the HTTP status of a URL, or 000 when nothing answers.
http_status() {
  curl --silent --output /dev/null --max-time 2 --write-out '%{http_code}' "$1" || true
}

# PIDs (and process groups) of the services this script started.
STARTED_PIDS=()

# Stops every service this script started. Each runs in its own process
# group (set -m), so the whole group is signalled: run.sh, bun, and the
# server it spawns.
stop_services() {
  local pid
  ((${#STARTED_PIDS[@]} > 0)) || return 0
  echo
  echo "Stopping services..."
  for pid in "${STARTED_PIDS[@]}"; do
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
  done
  for pid in "${STARTED_PIDS[@]}"; do
    wait "$pid" 2>/dev/null || true
  done
}

# Waits until a URL returns 200, failing if the process exits or time runs out.
#   $1 service name, $2 health URL, $3 PID, $4 log file
wait_for_health() {
  local name="$1" url="$2" pid="$3" log="$4" status="000" elapsed
  for ((elapsed = 0; elapsed < HEALTH_TIMEOUT_SECONDS; elapsed++)); do
    status="$(http_status "$url")"
    [[ "$status" == "200" ]] && return 0
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "Last log lines ($log):" >&2
      tail -n 20 "$log" >&2 || true
      die "$name exited during startup."
    fi
    sleep 1
  done
  echo "Last log lines ($log):" >&2
  tail -n 20 "$log" >&2 || true
  die "$name was not healthy at $url after ${HEALTH_TIMEOUT_SECONDS}s (last status: $status)."
}

# Starts the backend services in the background, then the frontend in the foreground.
start_all() {
  command -v curl >/dev/null 2>&1 || die "curl is required to check service health."
  mkdir -p "$LOG_DIR"
  # Job control: each started process gets its own process group, so it can
  # be stopped as a whole. Ctrl+C reaches this script, whose traps stop them.
  set -m
  trap stop_services EXIT
  trap 'exit 130' INT TERM HUP

  local entry script dir host_var port_var path name url log pid
  for entry in "${SERVICES[@]}"; do
    IFS='|' read -r script dir host_var port_var path <<<"$entry"
    name="$(basename "$dir") service"
    url="$(health_url "$dir" "$host_var" "$port_var" "$path")"
    [[ "$(http_status "$url")" == "000" ]] ||
      die "something is already answering at $url. Stop the running $name first."

    log="$LOG_DIR/$(basename "$dir").log"
    echo
    echo "==> Starting $name (log: ${log#"$ROOT_DIR/"})"
    bash "$ROOT_DIR/$script" >"$log" 2>&1 &
    pid=$!
    STARTED_PIDS+=("$pid")
    wait_for_health "$name" "$url" "$pid" "$log"
    echo "    Healthy: $url"
  done

  echo
  echo "==> Starting the frontend (Ctrl+C stops everything)"
  # The frontend prints to this terminal. It is a tracked job too, so however
  # this script ends (Ctrl+C, closed terminal, frontend exit), everything stops.
  bash "$ROOT_DIR/$FRONTEND_RUN" &
  pid=$!
  STARTED_PIDS+=("$pid")
  wait "$pid"
}

# --- Main ----------------------------------------------------------------------

mode="all"
case "${1:-}" in
  "") ;;
  --no-start) mode="setup" ;;
  --start-only) mode="start" ;;
  --list) mode="list" ;;
  -h | --help)
    usage
    exit 0
    ;;
  *)
    usage >&2
    die "unknown option: $1"
    ;;
esac

check_lists_are_current

if [[ "$mode" == "list" ]]; then
  echo "Setup steps:"
  printf '  %s\n' "${STEPS[@]}"
  echo "Start order:"
  service_run_scripts | sed 's/^/  /'
  echo "  $FRONTEND_RUN (foreground)"
  exit 0
fi

[[ "$mode" == "start" ]] || run_setup

if [[ "$mode" == "setup" ]]; then
  echo "Start everything with ./SETUP.sh --start-only, or each part on its own:"
  service_run_scripts | sed 's/^/  .\//'
  echo "  ./$FRONTEND_RUN"
  exit 0
fi

start_all
