#!/usr/bin/env bash
# Shared helpers for Data Wizard setup scripts. Source this file; do not execute it.

DW_NETWORK="${DW_NETWORK:-data-wizard-net}"

dw_log() {
  printf '\033[1;34m[data-wizard]\033[0m %s\n' "$*"
}

dw_warn() {
  printf '\033[1;33m[data-wizard] WARN:\033[0m %s\n' "$*" >&2
}

dw_die() {
  printf '\033[1;31m[data-wizard] ERROR:\033[0m %s\n' "$*" >&2
  exit 1
}

dw_require_bun() {
  if ! command -v bun >/dev/null 2>&1; then
    dw_die "bun is required but was not found on PATH.
  Install it with Homebrew:  brew install oven-sh/bun/bun
  Or see https://bun.sh for other install options, then re-run this script."
  fi
}

# Sets DW_RUNTIME to "docker" or "podman". CONTAINER_RUNTIME overrides detection.
dw_detect_runtime() {
  if [ -n "${CONTAINER_RUNTIME:-}" ]; then
    command -v "$CONTAINER_RUNTIME" >/dev/null 2>&1 ||
      dw_die "CONTAINER_RUNTIME=$CONTAINER_RUNTIME but it was not found on PATH."
    DW_RUNTIME="$CONTAINER_RUNTIME"
  elif command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
    DW_RUNTIME="docker"
  elif command -v podman >/dev/null 2>&1; then
    DW_RUNTIME="podman"
  else
    dw_die "No container runtime found. Install one of:
  Podman:  brew install podman docker-compose   (then: podman machine init)
  Docker:  https://docs.docker.com/desktop/"
  fi
  export DW_RUNTIME
}

dw_ensure_runtime_ready() {
  if ! "$DW_RUNTIME" info >/dev/null 2>&1; then
    if [ "$DW_RUNTIME" = "podman" ]; then
      dw_log "Starting podman machine..."
      podman machine start >/dev/null 2>&1 || dw_die "Could not start podman machine. Try: podman machine init && podman machine start"
      "$DW_RUNTIME" info >/dev/null 2>&1 || dw_die "podman machine started but podman is still unreachable."
    else
      dw_die "$DW_RUNTIME is installed but not running. Start it and re-run."
    fi
  fi
  "$DW_RUNTIME" compose version >/dev/null 2>&1 ||
    dw_die "'$DW_RUNTIME compose' is unavailable. Install a compose provider: brew install docker-compose"
}

dw_compose() {
  "$DW_RUNTIME" compose "$@"
}

dw_ensure_network() {
  if ! "$DW_RUNTIME" network inspect "$DW_NETWORK" >/dev/null 2>&1; then
    dw_log "Creating network $DW_NETWORK"
    "$DW_RUNTIME" network create "$DW_NETWORK" >/dev/null
  fi
}

dw_ensure_env() {
  local dir="$1"
  if [ -f "$dir/.env.example" ] && [ ! -f "$dir/.env" ]; then
    cp "$dir/.env.example" "$dir/.env"
    dw_log "Created $dir/.env from .env.example"
  fi
}

# dw_wait_for <description> <timeout-seconds> <command...>
dw_wait_for() {
  local desc="$1" timeout="$2"
  shift 2
  local waited=0
  until "$@" >/dev/null 2>&1; do
    if [ "$waited" -ge "$timeout" ]; then
      dw_die "Timed out after ${timeout}s waiting for $desc"
    fi
    sleep 2
    waited=$((waited + 2))
  done
  dw_log "$desc is ready"
}

# dw_load_env <dir>: export variables from <dir>/.env into the current shell.
dw_load_env() {
  local file="$1/.env"
  [ -f "$file" ] || dw_die "Missing $file (copy it from .env.example)"
  set -a
  # shellcheck disable=SC1090
  source "$file"
  set +a
}
