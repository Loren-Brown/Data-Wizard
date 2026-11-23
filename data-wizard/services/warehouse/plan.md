# services/warehouse - Warehouse Registry, Status, and Schema Browsing (PROPOSED)

Status: approved by developer 2026-11-22.

## Design
A static registry lists four warehouses. Only `local-postgres` is real (the mock warehouse
Postgres container); the other three are fake and always report `offline`.

| id | name | type | real |
| --- | --- | --- | --- |
| `local-postgres` | Local Postgres (Mock Warehouse) | postgres | yes |
| `snowflake-prod` | Snowflake (Production) | snowflake | no |
| `bigquery-analytics` | BigQuery (Analytics) | bigquery | no |
| `redshift-legacy` | Redshift (Legacy) | redshift | no |

Routes (all JSON):
| Method | Path | Response |
| --- | --- | --- |
| `GET` | `/warehouses` | `200 [{id, name, type}]` |
| `GET` | `/warehouses/:id/status` | `200 {id, status: "online" or "offline", checkedAt, latencyMs?, error?}` |
| `GET` | `/warehouses/:id/schemas` | `200 [{schema, tables: [{name, type}]}]`, `503` if offline, `404` if unknown |

The real warehouse is checked with `SELECT 1` and browsed through `information_schema.tables`
(excluding `pg_catalog`, `information_schema`, and `pg_toast`). The database access is injected
as a small `query(sql)` function so tests run without Postgres.

## Test cases
### src/warehouses.ts (registry)
- [ ] Registry contains exactly 4 warehouses, exactly 1 of them real.
- [ ] Every fake warehouse has a unique id and a non-postgres type.

### GET /warehouses
- [ ] Returns all 4 warehouses with `id`, `name`, `type` (no internal fields).

### GET /warehouses/:id/status
- [ ] Real warehouse returns `online` with `latencyMs` when `query` succeeds.
- [ ] Real warehouse returns `offline` with an `error` message when `query` throws (still HTTP 200).
- [ ] Fake warehouses always return `offline` without calling `query`.
- [ ] Unknown id returns `404 {"error":"Unknown warehouse"}`.

### GET /warehouses/:id/schemas
- [ ] Real warehouse groups `information_schema` rows into `[{schema, tables}]`, sorted by schema then table.
- [ ] Real warehouse returns `503 {"error":"Warehouse offline"}` when `query` throws.
- [ ] Fake warehouses return `503 {"error":"Warehouse offline"}`.
- [ ] Unknown id returns `404`.
