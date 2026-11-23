# trino - Initial Test Cases

Trino query layer in its own Compose stack, separate from the warehouse Postgres stack.
There is no application code here, so verification is the integration smoke test in
`scripts/smoke-test.sh` (run by `setup.sh` after the warehouse is ingested).

## scripts/smoke-test.sh
- [ ] `SHOW CATALOGS` includes `warehouse` (PostgreSQL connector).
- [ ] `SHOW CATALOGS` includes `memory` (memory connector for views/functions).
- [ ] `SELECT count(*) FROM warehouse.raw_employee.messy_employee_dataset` returns > 0, proving
      Trino reaches `data-wizard-postgres` over `data-wizard-net` with the `.env` credentials.
- [ ] Exits non-zero with a descriptive message when any check fails.

## Lifecycle scripts (manual / setup.sh verification)
- [ ] `scripts/start.sh` creates `data-wizard-net` if missing and waits for `health-check`.
- [ ] `scripts/reset.sh` recreates the container from scratch and is safe to run repeatedly.
- [ ] Trino starts and becomes healthy even if the warehouse is not running yet (catalog
      connections are lazy); only the smoke test requires the warehouse.
