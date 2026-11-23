#!/usr/bin/env bash
# Run once by the Postgres image entrypoint, on a fresh data volume only (scripts/reset.sh).
# Creates one login role per service so each can reach only its own database:
#   warehouse_svc -> $POSTGRES_DB (read-only on every schema the admin role creates)
#   users_svc     -> users (owner; table and default user from /opt/data-wizard/users)
set -euo pipefail

psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -v admin="$POSTGRES_USER" \
  -v warehouse_db="$POSTGRES_DB" \
  -v warehouse_pw="$WAREHOUSE_SVC_PASSWORD" \
  -v users_pw="$USERS_SVC_PASSWORD" <<'SQL'
CREATE ROLE warehouse_svc LOGIN PASSWORD :'warehouse_pw';
CREATE ROLE users_svc LOGIN PASSWORD :'users_pw';

REVOKE CONNECT, TEMPORARY ON DATABASE :"warehouse_db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"warehouse_db" TO warehouse_svc;
ALTER DEFAULT PRIVILEGES FOR ROLE :"admin" GRANT USAGE ON SCHEMAS TO warehouse_svc;
ALTER DEFAULT PRIVILEGES FOR ROLE :"admin" GRANT SELECT ON TABLES TO warehouse_svc;

CREATE DATABASE users OWNER users_svc;
REVOKE CONNECT, TEMPORARY ON DATABASE users FROM PUBLIC;
GRANT CONNECT ON DATABASE users TO users_svc;
SQL

psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d users \
  -c "SET ROLE users_svc" \
  -f /opt/data-wizard/users/schema.sql \
  -f /opt/data-wizard/users/seed.sql
