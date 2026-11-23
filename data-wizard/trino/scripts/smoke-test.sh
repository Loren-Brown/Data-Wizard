#!/usr/bin/env bash
# Verify Trino can see both catalogs and query a raw warehouse table through the PostgreSQL connector.
set -euo pipefail
TRINO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$TRINO_DIR/../scripts/lib.sh"

dw_detect_runtime
cd "$TRINO_DIR"

trino_sql() {
  dw_compose exec -T trino trino --output-format=TSV --execute "$1"
}

catalogs="$(trino_sql "SHOW CATALOGS")"
for catalog in warehouse memory; do
  grep -qx "$catalog" <<<"$catalogs" || dw_die "Trino catalog '$catalog' is missing (found: $(tr '\n' ' ' <<<"$catalogs"))"
done

rows="$(trino_sql "SELECT count(*) FROM warehouse.raw_employee.messy_employee_dataset" | tr -d '"')"
[ "${rows:-0}" -gt 0 ] || dw_die "Smoke test failed: warehouse.raw_employee.messy_employee_dataset returned '$rows'"
dw_log "Trino smoke test passed: $rows employee rows visible via warehouse catalog"
