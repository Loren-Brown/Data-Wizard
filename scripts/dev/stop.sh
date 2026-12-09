#!/usr/bin/env bash
# Stops stale Data Wizard dev processes: anything left over from `bun start`
# or a package's `bun run dev`, or a stuck service that still holds a port.
#
#   bun stop                           stop every stale project process
#   bash scripts/dev/stop.sh --list    only show what would be stopped
#
# What counts as a project process (and nothing else is touched):
#   1. A bun or node process listening on a project port (USERS_PORT,
#      WAREHOUSE_PORT, AGENT_PORT, DATA_QUALITY_PORT, TRANSFORM_PORT, APP_PORT; read from each
#      component's .env, then .env.example).
#   2. A bun process whose working directory is inside data-wizard/ (dev
#      servers, including `bun --hot` copies that failed to listen).
# Processes get SIGTERM, then SIGKILL after 5 seconds if they are still running.
# Your shell, editors, and VS Code's own node processes are never matched:
# they are neither bun nor listening on the project ports.
# The Postgres container is not touched (manage it with Docker).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# Seconds to wait after SIGTERM before sending SIGKILL.
GRACE_SECONDS=5

# shellcheck source=scripts/dev/lib/env.sh
source "$ROOT_DIR/scripts/dev/lib/env.sh"

# Project ports, as "component dir|port variable". Add a new service's port here.
PORTS=(
  "data-wizard/services/users|USERS_PORT"
  "data-wizard/services/warehouse|WAREHOUSE_PORT"
  "data-wizard/services/agent|AGENT_PORT"
  "data-wizard/services/dataQuality|DATA_QUALITY_PORT"
  "data-wizard/services/transform|TRANSFORM_PORT"
  "data-wizard/app|APP_PORT"
)

# Prints an error and exits.
die() {
  echo "Error: $*" >&2
  exit 1
}

# Prints usage.
usage() {
  sed -n '5,6p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

# Prints a component's port, from its .env (then .env.example), or nothing.
#   $1 component dir, $2 port variable
port_of() {
  (
    load_env_files "$ROOT_DIR/$1/.env" "$ROOT_DIR/$1/.env.example"
    echo "${!2:-}"
  )
}

# Prints a process's command name (e.g. bun), or nothing if it has exited.
#   $1 PID
command_of() {
  # lsof -Fc prints "c<command>"; it works where ps is restricted.
  lsof -a -p "$1" -d cwd -Fc 2>/dev/null | sed -n 's/^c//p' | head -n 1 || true
}

# Prints "PID reason" for every project process, one per line (may repeat a PID).
find_project_processes() {
  local entry dir var port pid name line cwd=""

  # 1. bun/node listeners on project ports.
  for entry in "${PORTS[@]}"; do
    IFS='|' read -r dir var <<<"$entry"
    port="$(port_of "$dir" "$var")"
    [[ -n "$port" ]] || continue
    while IFS= read -r pid; do
      [[ -n "$pid" ]] || continue
      name="$(command_of "$pid")"
      if [[ "$name" == "bun" || "$name" == "node" ]]; then
        echo "$pid listening on port $port ($var)"
      else
        echo "Skipping PID $pid on port $port: it is '$name', not a bun or node process." >&2
      fi
    done < <(lsof -nP -t -iTCP:"$port" -sTCP:LISTEN 2>/dev/null || true)
  done

  # 2. bun processes working inside data-wizard/. lsof -F prints a
  #    "p<pid>" line, then "n<path>" for the cwd.
  pid=""
  while IFS= read -r line; do
    case "$line" in
      p*) pid="${line#p}" ;;
      n*)
        cwd="${line#n}"
        if [[ "$cwd" == "$ROOT_DIR/data-wizard/"* ]]; then
          echo "$pid bun in ${cwd#"$ROOT_DIR/"}"
        fi
        ;;
    esac
  done < <(lsof -a -c bun -d cwd -Fpn 2>/dev/null || true)
}

# Prints a process's full command line.
#   $1 PID
describe() {
  local text
  text="$(ps -o command= -p "$1" 2>/dev/null | cut -c1-120 || true)"
  echo "${text:-$(command_of "$1")}"
}

# --- Main ----------------------------------------------------------------------

mode="stop"
case "${1:-}" in
  "") ;;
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

command -v lsof >/dev/null 2>&1 || die "lsof is required."

# Collect unique PIDs (with the first reason seen), never this script or its parent.
declare -a PIDS=()
declare -a REASONS=()
while IFS= read -r line; do
  pid="${line%% *}"
  [[ "$pid" =~ ^[0-9]+$ ]] || continue
  [[ "$pid" == "$$" || "$pid" == "$PPID" ]] && continue
  seen=false
  for existing in "${PIDS[@]+"${PIDS[@]}"}"; do
    [[ "$existing" == "$pid" ]] && seen=true
  done
  [[ "$seen" == true ]] && continue
  PIDS+=("$pid")
  REASONS+=("${line#* }")
done < <(find_project_processes)

if ((${#PIDS[@]} == 0)); then
  echo "No stale Data Wizard processes found."
  exit 0
fi

echo "Data Wizard processes:"
for i in "${!PIDS[@]}"; do
  printf '  %-7s %-40s %s\n' "${PIDS[$i]}" "${REASONS[$i]}" "$(describe "${PIDS[$i]}")"
done

if [[ "$mode" == "list" ]]; then
  echo "(--list: nothing stopped)"
  exit 0
fi

echo "Stopping ${#PIDS[@]} process(es)..."
kill -TERM "${PIDS[@]}" 2>/dev/null || true

# Wait for them to exit, then force any that are still running.
for ((elapsed = 0; elapsed < GRACE_SECONDS * 4; elapsed++)); do
  alive=()
  for pid in "${PIDS[@]}"; do
    kill -0 "$pid" 2>/dev/null && alive+=("$pid")
  done
  ((${#alive[@]} == 0)) && break
  sleep 0.25
done

alive=()
for pid in "${PIDS[@]}"; do
  kill -0 "$pid" 2>/dev/null && alive+=("$pid")
done
if ((${#alive[@]} > 0)); then
  echo "Still running after ${GRACE_SECONDS}s; sending SIGKILL to: ${alive[*]}"
  kill -KILL "${alive[@]}" 2>/dev/null || true
fi

echo "Done. Start again with: bun start"
