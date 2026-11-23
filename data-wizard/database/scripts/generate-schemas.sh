#!/usr/bin/env bash
# Ask the LLM (OpenRouter) to propose typed DDL for each raw table and write it to schemas/.
# Pass --force to regenerate files that already exist.
set -euo pipefail
DATABASE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$DATABASE_DIR/../scripts/lib.sh"

dw_require_bun
dw_detect_runtime
dw_load_env "$DATABASE_DIR"
[ -n "${OPENROUTER_API_KEY:-}" ] || dw_die "Set OPENROUTER_API_KEY in $DATABASE_DIR/.env first."

cd "$DATABASE_DIR"
bun run src/generate-schemas.ts "$@"
