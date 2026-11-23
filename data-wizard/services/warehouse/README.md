# services/warehouse

Interface to the mock warehouse database in the Postgres container ([`../../database`](../../database)):
browsing schemas/tables and reading raw and typed data for the warehouse explorer.

## Status
Warehouse registry, connection status, and schema browsing. One real warehouse
(`local-postgres`) plus three fake, always-offline warehouses for demoing the picker. See
[plan.md](plan.md) for the registry and route contract.

## Configuration (`.env`)
| Variable | Default | Notes |
| --- | --- | --- |
| `PORT` | `4004` | |
| `PGHOST` | `localhost` | |
| `PGPORT` | `5432` | Host port from `database/.env` (`POSTGRES_PORT`). |
| `PGDATABASE` | `warehouse` | |
| `PGUSER` / `PGPASSWORD` | `warehouse_svc` / `warehouse_svc` | Read-only role that can connect only to `warehouse`, not `users`. Password must match `WAREHOUSE_SVC_PASSWORD` in `database/.env`. |

## API
| Method | Path | Response |
| --- | --- | --- |
| `GET` | `/health` | `200` ok, or `503` degraded with a `postgres` error when the warehouse container is down |
| `GET` | `/warehouses` | `200 [{id, name, type}]` (4 entries) |
| `GET` | `/warehouses/:id/status` | `200 {id, status: "online" or "offline", checkedAt, latencyMs?, error?}`; `404` unknown id |
| `GET` | `/warehouses/:id/schemas` | `200 [{schema, tables: [{name, type}]}]`; `503` offline; `404` unknown id |

## Modules
- `src/config.ts`: `loadConfig(env)`.
- `src/client.ts`: `createPool(config)` returns a lazy `pg.Pool` (2s connect timeout).
- `src/warehouses.ts`: the static registry (`WAREHOUSES`, `findWarehouse`, `toPublic`).
- `src/routes.ts`: `registerWarehouseRoutes(app, query)` and `groupSchemas(rows)`.
- `src/app.ts`: `createApp(config, deps?)`. `deps.query` replaces the pool in tests; `src/index.ts` starts the server.

## Tests
`bun test` (see [../plan.md](../plan.md)).
