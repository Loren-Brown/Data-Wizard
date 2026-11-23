# trino/

Trino query engine (`data-wizard-trino`) in its own Compose stack. It queries the `warehouse`
database in the Postgres container (defined in [`../database`](../database)) over the shared external
`data-wizard-net` network, and provides an in-memory catalog for views and SQL functions.

## Layout
| Path | Purpose |
| --- | --- |
| `docker-compose.yml` | Trino only (`trinodb/trino`, pinned via `TRINO_VERSION`). Joins `data-wizard-net`. |
| `catalog/warehouse.properties` | PostgreSQL connector pointing at `data-wizard-postgres`. Credentials come from `.env` via `${ENV:...}`. |
| `catalog/memory.properties` | Memory connector for transforms (views, SQL functions). Contents are lost on restart. |
| `.env.example` | Trino version/port and warehouse connection settings. Copied to `.env` by the scripts. |
| `scripts/start.sh` | Ensure network + `.env`, `compose up -d`, wait for Trino's `health-check`. |
| `scripts/reset.sh` | `compose down -v` then `start.sh`. |
| `scripts/smoke-test.sh` | Check both catalogs exist and query a raw warehouse table through Trino. |
| `scripts/stop.sh` | `compose down`. |

## Catalogs
| Catalog | Connector | Use |
| --- | --- | --- |
| `warehouse` | PostgreSQL | Read source data: `warehouse.raw_<dataset>.<table>` and typed `warehouse.<dataset>.<table>`. |
| `memory` | Memory | Create transform views and SQL functions (the PostgreSQL connector cannot create views). |

## Endpoints
- From the host: `http://localhost:$TRINO_PORT` (default `8080`), user header any value (no auth).
- CLI: `<runtime> compose exec trino trino --execute "SHOW CATALOGS"`.

## Configuration contract with database
`WAREHOUSE_PG_*` in `.env` connects as the read-only `warehouse_svc` role. Its password must
match `WAREHOUSE_SVC_PASSWORD` in `../database/.env`, and the role cannot open the `users`
database. The host is the
Postgres container name, and the port is the container port (`5432`), not the host port.

## Tests
See [plan.md](plan.md); `scripts/smoke-test.sh` is the executable check.
