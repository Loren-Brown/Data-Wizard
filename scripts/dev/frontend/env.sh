#!/usr/bin/env bash
# Shared helper: creates .env from .env.example in the given directory if
# .env is missing. Never overwrites an existing .env.
# Usage: source env.sh && ensure_env_file <dir>

ensure_env_file() {
  local dir="$1"
  if [[ -f "$dir/.env" ]]; then
    return 0
  fi
  if [[ ! -f "$dir/.env.example" ]]; then
    echo "No .env.example in $dir; cannot create .env" >&2
    return 1
  fi
  cp "$dir/.env.example" "$dir/.env"
  echo "Created $dir/.env from .env.example"
}
