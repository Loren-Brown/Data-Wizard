#!/usr/bin/env bash
# Integration check, run after ingest: each service role reaches only its own database,
# warehouse_svc can read the ingested data, and the default user is seeded.
set -euo pipefail
DATABASE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$DATABASE_DIR/../scripts/lib.sh"

dw_detect_runtime
dw_load_env "$DATABASE_DIR"
cd "$DATABASE_DIR"

# as_role <role> <password> <database> <sql>: run over TCP so password auth and CONNECT grants apply.
as_role() {
  dw_compose exec -T -e PGPASSWORD="$2" postgres \
    psql -h localhost -U "$1" -d "$3" -v ON_ERROR_STOP=1 -qAt -c "$4"
}

expect_refused() {
  local out
  if out="$(as_role "$1" "$2" "$3" "SELECT 1" 2>&1)"; then
    dw_die "Verify failed: $1 could connect to database $3"
  fi
  grep -q "permission denied for database" <<<"$out" ||
    dw_die "Verify failed: $1 -> $3 failed for an unexpected reason: $out"
}

rows="$(as_role warehouse_svc "$WAREHOUSE_SVC_PASSWORD" "$POSTGRES_DB" \
  "SELECT count(*) FROM raw_employee.messy_employee_dataset")" ||
  dw_die "Verify failed: warehouse_svc cannot read the warehouse (see psql error above)"
[ "$rows" -gt 0 ] || dw_die "Verify failed: warehouse_svc sees no employee rows"

dark_mode="$(as_role users_svc "$USERS_SVC_PASSWORD" users \
  "SELECT dark_mode FROM users WHERE email = 'loren.brown@realfakedomain.com'")" ||
  dw_die "Verify failed: users_svc cannot read the users table (see psql error above)"
[ "$dark_mode" = "t" ] || dw_die "Verify failed: default user missing or dark_mode is not true (got '$dark_mode')"

expect_refused warehouse_svc "$WAREHOUSE_SVC_PASSWORD" users
expect_refused users_svc "$USERS_SVC_PASSWORD" "$POSTGRES_DB"

dw_log "Database verify passed: warehouse_svc reads $rows employee rows, users_svc sees the default user, and neither role can open the other's database"
