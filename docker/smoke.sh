#!/usr/bin/env bash
# Smoke test for the Docker Compose stack: after `docker compose up --build -d`,
# checks the app and every service's health through the web server.
#
#   docker/smoke.sh           checks http://127.0.0.1:${DATA_WIZARD_PORT:-8080}
set -uo pipefail

BASE="http://127.0.0.1:${DATA_WIZARD_PORT:-8080}"
failures=0

# Checks one URL answers 200 and its body contains some text.
#   $1 label, $2 path, $3 expected text
check() {
  local body status
  body="$(curl -s -m 10 -w $'\n%{http_code}' "$BASE$2")"
  status="${body##*$'\n'}"
  body="${body%$'\n'*}"
  if [[ "$status" == "200" && "$body" == *"$3"* ]]; then
    echo "ok    $1 ($2)"
  else
    echo "FAIL  $1 ($2): HTTP $status"
    failures=$((failures + 1))
  fi
}

check "web server" /healthz ok
check "app" / "<html"
check "app client route" /explorer "<html"
check "users service" /users/health '"status":"ok"'
check "warehouse service" /warehouse/health '"status":"ok"'
check "agent service" /agent/health '"status":"ok"'
check "data quality service" /data-quality/health '"status":"ok"'
check "transform service" /transform/health '"status":"ok"'
check "demo user (database seeded)" "/users/user/loren.brown@data-wizard.demo" "Loren"

if ((failures > 0)); then
  echo "$failures check(s) failed. See: docker compose ps; docker compose logs <service>"
  exit 1
fi
echo "All checks passed: open $BASE"
