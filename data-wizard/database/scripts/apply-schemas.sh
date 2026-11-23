#!/usr/bin/env bash
# Apply each committed schemas/*.sql in its own transaction. Failures warn but do not abort.
set -euo pipefail
DATABASE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$DATABASE_DIR/../scripts/lib.sh"

dw_detect_runtime
dw_load_env "$DATABASE_DIR"
cd "$DATABASE_DIR"

shopt -s nullglob
files=(schemas/*.sql)
if [ ${#files[@]} -eq 0 ]; then
  dw_warn "No committed schemas in schemas/. Run scripts/generate-schemas.sh to create typed tables."
  exit 0
fi

failed=0
for file in "${files[@]}"; do
  if dw_compose exec -T postgres psql -q -v ON_ERROR_STOP=1 --single-transaction \
    -U "$POSTGRES_USER" -d "$POSTGRES_DB" <"$file" >/dev/null; then
    dw_log "Applied $file"
  else
    dw_warn "Failed to apply $file (rolled back)"
    failed=$((failed + 1))
  fi
done
[ "$failed" -eq 0 ] || dw_warn "$failed schema file(s) failed to apply"
