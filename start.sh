#!/usr/bin/env bash
# Starts the whole Data Wizard project for local development (after ./setup.sh).
#
#   ./start.sh          start every backend service, then the frontend
#   ./start.sh --list   print the start order
#
# Backend services start in the background, in order (logs in .dev-logs/),
# each one waited on until its health check returns 200. The frontend then
# runs in the foreground. Ctrl+C stops the frontend and every service this
# script started. Starting never resets data; ./setup.sh does that.
#
# KEEP THE LISTS CURRENT: every scripts/dev/**/run.sh must appear in SERVICES
# or FRONTEND_RUN. The script refuses to run if one is missing.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="$ROOT_DIR/.dev-logs"
# Seconds to wait for each service's health check after starting it.
HEALTH_TIMEOUT_SECONDS=30

# shellcheck source=scripts/dev/lib/env.sh
source "$ROOT_DIR/scripts/dev/lib/env.sh"
# shellcheck source=scripts/dev/lib/check-listed.sh
source "$ROOT_DIR/scripts/dev/lib/check-listed.sh"

# Backend services, started in this order in the background. Each entry is
#   "run script|service dir|host variable|port variable|health path"
# The host and port are read from the service's .env, then .env.example.
SERVICES=(
  "scripts/dev/services/users/run.sh|data-wizard/services/users|USERS_HOST|USERS_PORT|/users/health"
  "scripts/dev/services/warehouse/run.sh|data-wizard/services/warehouse|WAREHOUSE_HOST|WAREHOUSE_PORT|/warehouse/health"
  "scripts/dev/services/agent/run.sh|data-wizard/services/agent|AGENT_HOST|AGENT_PORT|/agent/health"
  "scripts/dev/services/data-quality/run.sh|data-wizard/services/dataQuality|DATA_QUALITY_HOST|DATA_QUALITY_PORT|/data-quality/health"
  "scripts/dev/services/transform/run.sh|data-wizard/services/transform|TRANSFORM_HOST|TRANSFORM_PORT|/transform/health"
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
  sed -n '4,5p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

# Prints the run script of every SERVICES entry.
service_run_scripts() {
  local entry
  for entry in "${SERVICES[@]}"; do
    echo "${entry%%|*}"
  done
}

# Checks SERVICES and FRONTEND_RUN against the run scripts on disk.
check_lists_are_current() {
  local runs=() run
  while IFS= read -r run; do runs+=("$run"); done < <(service_run_scripts)
  check_listed run.sh "SERVICES or FRONTEND_RUN" start.sh "${runs[@]}" "$FRONTEND_RUN"
}

# Prints a service's health URL, from its .env (then .env.example).
#   $1 service dir, $2 host variable, $3 port variable, $4 health path
health_url() {
  (
    load_env_files "$ROOT_DIR/$1/.env" "$ROOT_DIR/$1/.env.example"
    echo "http://${!2}:${!3}$4"
  )
}

# Succeeds when something accepts TCP connections on a host and port, even if
# it never answers HTTP (for example a stuck earlier copy of a service).
#   $1 host, $2 port
port_in_use() {
  (exec 3<>"/dev/tcp/$1/$2") 2>/dev/null
}

# Prints the host and port of an http URL, separated by a space.
#   $1 URL, e.g. http://127.0.0.1:4001/users/health
host_and_port() {
  local rest="${1#*://}"
  rest="${rest%%/*}"
  echo "${rest%:*} ${rest##*:}"
}

# Prints the HTTP status of a URL, or 000 when nothing answers.
http_status() {
  curl --silent --output /dev/null --max-time 2 --write-out '%{http_code}' "$1" || true
}

# PIDs (and process groups) of the processes this script started.
STARTED_PIDS=()

# Stops every process this script started. Each runs in its own process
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
    # `bun --hot` stays alive after a failed listen, so check the log too.
    if grep -q "EADDRINUSE" "$log" 2>/dev/null; then
      echo "Last log lines ($log):" >&2
      tail -n 20 "$log" >&2 || true
      die "$name could not listen: its port is already in use. Stop whatever is using it (see above), then re-run."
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

  local entry script dir host_var port_var path name url log pid host port
  for entry in "${SERVICES[@]}"; do
    IFS='|' read -r script dir host_var port_var path <<<"$entry"
    name="$(basename "$dir") service"
    [[ -d "$ROOT_DIR/$dir/node_modules" ]] || die "$name is not set up. Run ./setup.sh first."
    url="$(health_url "$dir" "$host_var" "$port_var" "$path")"
    read -r host port <<<"$(host_and_port "$url")"
    if port_in_use "$host" "$port"; then
      die "port $port is already in use (another $name, or a stuck earlier copy that no longer answers). Stop it first, e.g. lsof -ti:$port | xargs kill"
    fi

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

case "${1:-}" in
  "")
    check_lists_are_current
    start_all
    ;;
  --list)
    check_lists_are_current
    echo "Start order:"
    service_run_scripts | sed 's/^/  /'
    echo "  $FRONTEND_RUN (foreground)"
    ;;
  -h | --help)
    usage
    ;;
  *)
    usage >&2
    die "unknown option: $1"
    ;;
esac
