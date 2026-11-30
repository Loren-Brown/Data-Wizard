#!/usr/bin/env bash
# Shared env helpers for the dev scripts. Source this file, then call:
#   ensure_env_file <dir>         copy <dir>/.env.example to <dir>/.env if .env is missing
#   load_env_files <file>...      export KEY=VALUE pairs; earlier files win, shell wins over all
#
# Precedence matches the app's Bun scripts: shell environment, then .env, then
# .env.example. Usage: source scripts/dev/lib/env.sh

# Creates .env from .env.example in the given directory if .env is missing.
# Never overwrites an existing .env.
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

# Exports variables from simple KEY=VALUE env files. A variable that is
# already set (from the shell or an earlier file) is never overwritten, so
# pass files from highest to lowest priority, e.g. `.env .env.example`.
# Blank lines and # comments are skipped; one pair of surrounding quotes is
# removed from values. Missing files are ignored.
load_env_files() {
  local file line key value
  for file in "$@"; do
    [[ -f "$file" ]] || continue
    while IFS= read -r line || [[ -n "$line" ]]; do
      line="${line%$'\r'}"
      [[ "$line" =~ ^[[:space:]]*(#|$) ]] && continue
      [[ "$line" =~ ^[[:space:]]*([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]] || continue
      key="${BASH_REMATCH[1]}"
      value="${BASH_REMATCH[2]}"
      if [[ "$value" =~ ^\"(.*)\"$ || "$value" =~ ^\'(.*)\'$ ]]; then
        value="${BASH_REMATCH[1]}"
      fi
      if [[ -z "${!key+set}" ]]; then
        export "$key=$value"
      fi
    done < "$file"
  done
}
