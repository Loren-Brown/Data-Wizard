#!/usr/bin/env bash
# Creates the local Data Wizard Postgres container from scratch and runs it.
#
# One container holds two databases: "data-wizard" (app data) and
# "demo-warehouse" (example CSVs). The postgres image runs sql/*.sql in name
# order on first start; this script only manages the container. Re-running it
# deletes the old container and every change made since, then rebuilds.
#
# DEV ONLY: trust auth, no real security. The port binds to DB_HOST
# (127.0.0.1 by default) so the database is not reachable from the network.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
DATASETS_DIR="$REPO_ROOT/Assignment Notes/Example Datasets"
READY_TIMEOUT_SECONDS=180

# shellcheck source=../lib/env.sh
source "$SCRIPT_DIR/../lib/env.sh"

# Prints an error and exits.
die() {
  echo "Error: $*" >&2
  exit 1
}

# --- Preconditions -----------------------------------------------------------

command -v docker >/dev/null 2>&1 ||
  die "docker not found on PATH. Install Docker Desktop (https://www.docker.com/products/docker-desktop/), start it once, and re-run."
if ! docker_info_output=$(docker info 2>&1); then
  if [[ "$docker_info_output" =~ [Pp]ermission\ denied ]]; then
    die "Permission denied on the Docker socket. Check that your user can run docker (try: docker info)."$'\n'"$docker_info_output"
  fi
  die "Cannot reach the Docker engine. Start Docker Desktop and re-run."$'\n'"$docker_info_output"
fi
[[ -d "$DATASETS_DIR" ]] || die "Example datasets not found at: $DATASETS_DIR"

ensure_env_file "$SCRIPT_DIR"
# Shell environment wins, then .env, then .env.example.
load_env_files "$SCRIPT_DIR/.env" "$SCRIPT_DIR/.env.example"
for name in DB_CONTAINER_NAME DB_IMAGE DB_HOST DB_PORT DB_USER DB_PASSWORD; do
  [[ -n "${!name:-}" ]] || die "$name is not set. Check $SCRIPT_DIR/.env.example."
done

# --- Recreate the container --------------------------------------------------

if docker container inspect "$DB_CONTAINER_NAME" >/dev/null 2>&1; then
  echo "Removing existing container $DB_CONTAINER_NAME..."
  docker rm --force "$DB_CONTAINER_NAME" >/dev/null
fi

echo "Starting $DB_IMAGE as $DB_CONTAINER_NAME on $DB_HOST:$DB_PORT..."
run_output=$(
  docker run --detach \
    --name "$DB_CONTAINER_NAME" \
    --env POSTGRES_USER="$DB_USER" \
    --env POSTGRES_PASSWORD="$DB_PASSWORD" \
    --env POSTGRES_DB=postgres \
    --env POSTGRES_HOST_AUTH_METHOD=trust \
    --env DEMO_WAREHOUSE_ADDRESS="postgresql://$DB_USER@$DB_HOST:$DB_PORT/demo-warehouse" \
    --publish "$DB_HOST:$DB_PORT:5432" \
    --volume "$SCRIPT_DIR/sql:/docker-entrypoint-initdb.d:ro" \
    --volume "$DATASETS_DIR:/datasets:ro" \
    "$DB_IMAGE" 2>&1
) || {
  if [[ "$run_output" =~ (already allocated|address already in use) ]]; then
    die "Port $DB_HOST:$DB_PORT is already in use. Stop whatever is using it, or set DB_PORT in $SCRIPT_DIR/.env."
  fi
  die "docker run failed:"$'\n'"$run_output"
}

# --- Wait for init to finish -------------------------------------------------
# During init the server only listens on a Unix socket. It accepts TCP
# connections only after every sql/*.sql script has succeeded, so a TCP
# pg_isready inside the container means setup is complete. A failed script
# stops the container.

echo "Creating databases and loading example data (this takes a few seconds)..."
for ((elapsed = 0; elapsed < READY_TIMEOUT_SECONDS; elapsed++)); do
  if [[ "$(docker container inspect --format '{{.State.Running}}' "$DB_CONTAINER_NAME" 2>/dev/null)" != "true" ]]; then
    echo "Container stopped during setup. Last log lines:" >&2
    docker logs --tail 40 "$DB_CONTAINER_NAME" >&2 || true
    die "Database setup failed; see the log above."
  fi
  if docker exec "$DB_CONTAINER_NAME" pg_isready --quiet --host 127.0.0.1 --username "$DB_USER" >/dev/null 2>&1; then
    echo "Ready."
    echo
    echo "  data-wizard:     postgresql://$DB_USER@$DB_HOST:$DB_PORT/data-wizard"
    echo "  demo-warehouse:  postgresql://$DB_USER@$DB_HOST:$DB_PORT/demo-warehouse"
    echo "  psql shell:      docker exec -it $DB_CONTAINER_NAME psql -U $DB_USER -d data-wizard"
    exit 0
  fi
  sleep 1
done

docker logs --tail 40 "$DB_CONTAINER_NAME" >&2 || true
die "Postgres was not ready after ${READY_TIMEOUT_SECONDS}s; see the log above."
