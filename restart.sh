#!/usr/bin/env bash
# Restarts the whole Data Wizard project for local development: stops every
# project process (./stop.sh), then starts everything again (./start.sh).
#
#   ./restart.sh        stop, then start
#
# start.sh then runs in the foreground as usual: Ctrl+C stops the frontend and
# every service it started. Restarting never resets data; ./setup.sh does that.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Prints usage.
usage() {
  sed -n '5p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

case "${1:-}" in
  "") ;;
  -h | --help)
    usage
    exit 0
    ;;
  *)
    usage >&2
    echo "Error: unknown option: $1" >&2
    exit 1
    ;;
esac

"$ROOT_DIR/stop.sh"
echo
# exec: start.sh replaces this script, so Ctrl+C reaches it directly.
exec "$ROOT_DIR/start.sh"
