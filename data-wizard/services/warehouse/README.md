# Warehouse Service

A read-only HTTP API that lets the app inspect a user's Postgres warehouses: list them, describe their schemas, tables and columns, and read sample rows. Connections come from the [users service](../users/README.md). With `view=virtual` it also serves the **virtual warehouse**: the [transform service](../transform/README.md)'s virtual tables laid over the real one, without ever writing to it. The service connects straight to each warehouse with the connection's stored address, using Bun's built-in Postgres client (`Bun.sql`). It has **no runtime dependencies**.

**POC / dev only: there is no authentication.** Every caller is trusted, and the service binds to `127.0.0.1` by default. Connection addresses are never returned or echoed in error messages.

```mermaid
flowchart LR
  app[React app<br/>localhost:3000] -- "JSON + CORS" --> router[app.ts<br/>router, CORS, errors]
  subgraph warehouse service :4002
    router --> handlers[handlers/*<br/>validation]
    handlers --> uc[UsersClient<br/>users-client.ts]
    handlers --> gw[WarehouseGateway<br/>sql-warehouse-gateway.ts]
    handlers --> tc[TransformClient<br/>transform-client.ts]
  end
  uc -- "GET /users/connections/{userId}<br/>GET /users/connection/{id}" --> users[users service :4001]
  tc -- "GET /transform/virtual/{id}<br/>(view=virtual only)" --> transform[transform service :4005]
  gw -- "Bun.sql, one client per address<br/>READ ONLY transactions" --> wh[(Postgres warehouses<br/>e.g. demo-warehouse)]
```

## API

The full contract is in [openapi.yaml](openapi.yaml) (OpenAPI 3.1.0). A unit test fails if the spec and the route table ever disagree.

| Method | Path | Success |
|---|---|---|
| GET | `/warehouse/health` | `200 {status, usersService}`, or `503` if the users service is unreachable |
| GET | `/warehouse/{userId}` | `200 {warehouses: [{warehouseConnectionId, name, environment}]}` |
| GET | `/warehouse/description/{warehouseConnectionId}` | `?view=original\|virtual` (default `original`). `200 {warehouseConnectionId, name, environment, schemas: [{name, tables: [{name, kind, columns: [{name, type, nullable, primaryKey}], origin?, virtualOf?}]}]}` |
| POST | `/warehouse/data` | Body `{warehouseConnectionId, schema, table, sampleLimit?, view?}` → `200 {…request, columns, rows}` |
| POST | `/warehouse/virtual/check` | Body `{warehouseConnectionId, queries: [{name, sql}], trialRows?}` → `200 {results: [{name, ok, columns?, error?}]}`. Used by the transform service. |

**Conventions:**
- JSON uses camelCase.
- IDs are UUIDs; a malformed one returns `400 invalid_id`.
- Errors look like `{ "error": { "code", "message", "field"? } }`.
- Every response carries CORS headers for `CORS_ORIGIN`, and `OPTIONS` returns `204`.

**Behaviour:**
- **Routing:** `/warehouse/health` and `/warehouse/data` are literal routes, so they're never treated as a `{userId}`. A wrong method returns `405`; for example, `GET /warehouse/data` returns `405 Allow: POST`.
- **Description:** lists every table and view the connection's role can read, outside `pg_*` and `information_schema`. Schemas and tables are sorted by name, and columns keep their table order. `type` is the Postgres type name, e.g. `integer`, `text`, `numeric`.
- **Data:** `sampleLimit` defaults to `25` and must be an integer from 1 to 1000. `schema` and `table` are matched exactly (case-sensitive) against the catalog; an unknown name returns `404`. It's a `POST` because browsers can't send a body with `GET`.
- **Values:** `bigint` and `numeric` values are strings, so there's no precision loss. Dates and timestamps are ISO strings, and `NULL` is `null`.

**The virtual warehouse (`view=virtual`):**
- **Description:** the service asks the transform service for the connection's current virtual tables (applied versions plus the pending draft) and lays them over the real description (`src/virtual/overlay.ts`). A fixed table appears as `<table>_virtual` **in place of** the original, and a table a transform adds appears as `<name>_virtual`, creating its schema if needed. Every table gets `origin` (`original`, `virtual`, or `draft`) and `virtualOf` (the replaced original, or `null`). Virtual columns are reported `nullable: true`; `primaryKey` comes from the transform's declared key.
- **Data:** a `<table>_virtual` table runs its compiled `SELECT` from the transform service as `SELECT * FROM (<sql>) AS q LIMIT $1`. A replaced original is `404`, and untouched tables read as usual. In the original view, `_virtual` names are just unknown tables.
- **Without the transform service:** `view=original` never calls it, so the service stays healthy and usable while the transform service is down. Virtual requests return `502 transform_service_unavailable`.
- **Check:** `/warehouse/virtual/check` runs each query in one read-only transaction, under its own savepoint:
  - a bound, wrapped **probe** reads the column names, and proves the text is one `SELECT`;
  - `PREPARE` reads the column types from `pg_prepared_statements.result_types`, and the statement is always deallocated;
  - a **trial read** of `trialRows` rows (default 100) catches errors that only happen on data;
  - a failure comes back as `ok: false` with the Postgres message, and the next query still runs.

  Duplicate output column names are refused.

**Error codes:**

| Code | Status | When |
|---|---|---|
| `invalid_id` | 400 | A path id is not a UUID |
| `invalid_json` | 400 | The body is not JSON |
| `validation_failed` | 400 | A bad data request field (`field` names it) |
| `not_found` | 404 | Unknown route, user, connection, or table |
| `method_not_allowed` | 405 | Known path, wrong method |
| `warehouse_not_supported` | 422 | The address is not `postgres://` or `postgresql://` |
| `users_service_unavailable` | 502 | The users service is down, timed out, or replied unexpectedly |
| `transform_service_unavailable` | 502 | `view=virtual` only: the transform service is down, timed out, or replied unexpectedly |
| `virtual_query_failed` | 422 | A virtual table's query was rejected by Postgres (message included) |
| `warehouse_unavailable` | 502 | Connection refused or timed out, database missing, login rejected, or query timed out |
| `internal_error` | 500 | Anything else; logged server-side, details never returned |

## Safety model

The service connects with whatever credentials each connection's address holds, so it limits what it will do:
- **Read-only:** every query runs in a `BEGIN READ ONLY` transaction with `SET LOCAL statement_timeout`.
- **A fixed set of queries:** two catalog queries and one sample `SELECT`, plus, for the virtual warehouse, the transform service's virtual `SELECT`s.
- **Virtual SQL stays read-only:** it is model-written (through the transform service), so it gets the same treatment as the agent's `getData`. It is wrapped as a subquery with a bound limit, so only a single `SELECT` fits and multi-statement text is refused, and it runs in the `READ ONLY` transaction with the statement timeout. Writes, data-modifying CTEs, and `SELECT 1; DELETE …` are rejected; an integration test checks the row count before and after.
- **No request text in SQL:**
  - Schema and table names are bound parameters in the catalog lookup.
  - The sample `SELECT` uses the names the catalog returned, quoted by `quoteIdentifier`.
  - The limit is a bound parameter.
- **No address in errors:** addresses may hold credentials, so connection errors are reduced to a short reason, such as `connection refused` or `database does not exist`.
- **Bounded connections:** there is one `Bun.sql` client per distinct address, with at most 2 connections, closed after 30 s idle. All are closed on SIGINT/SIGTERM.

## Run

```sh
bun install                                              # from the repository root: dependencies and .env files
bun start                                                # the database, every service, and the app
bun run --filter './data-wizard/services/warehouse' dev   # or only this service: http://127.0.0.1:4002/warehouse/health
```

It needs the users service and, for the demo connection, the `demo-warehouse` database.

From this folder: `bun run dev` (hot reload) or `bun run start`. Both load `.env.example`, then `.env` on top. `bun run dev` (and so `bun start`) also appends its output to `logs/dev.log` in this folder, which git ignores; it keeps earlier runs, so delete the file to start fresh.

## Configuration (`.env.example`)

| Variable | Default | Meaning |
|---|---|---|
| `WAREHOUSE_HOST` / `WAREHOUSE_PORT` | `127.0.0.1` / `4002` | Bind address and port; the app expects `http://localhost:4002` |
| `CORS_ORIGIN` | `http://localhost:3000` | Browser origin allowed to call the API |
| `USERS_SERVICE_URL` | `http://127.0.0.1:4001` | Users service base URL |
| `TRANSFORM_SERVICE_URL` | `http://127.0.0.1:4005` | Transform service base URL (virtual tables) |
| `UPSTREAM_TIMEOUT_MS` | `5000` | Timeout for each users or transform service call |
| `WAREHOUSE_CONNECT_TIMEOUT_MS` | `5000` | Warehouse connect timeout (rounded up to whole seconds) |
| `WAREHOUSE_STATEMENT_TIMEOUT_MS` | `10000` | Longest any warehouse query may run |
| `TEST_WAREHOUSE_ADDRESS` | `postgresql://admin@127.0.0.1:5432/demo-warehouse` | Integration tests only |

The code has no defaults. A missing or invalid variable stops startup with an error naming it.

## Code layout

Follows the Service File Organization rule (`.claude/rules/backend.md`). `gateway/` is a feature folder: it reads customer warehouses, so it isn't this service's storage.

| Path | Purpose |
|---|---|
| `src/server.ts` | Entry point: config, clients, `Bun.serve`, graceful shutdown |
| `src/app.ts` | Route table, most-specific path matching, `404`/`405`, CORS preflight, error responses |
| `src/handlers/*.ts` | `health`, `warehouses`, `description` and `data` (both with `view`), `virtual-check`, plus `connection.ts` (shared connection lookup and address check) |
| `src/validation.ts` | UUID parameters, `view`, the data and check request bodies, Postgres address check |
| `src/clients/users-client.ts` | `UsersClient` interface and its `fetch` implementation (timeout, response checks, `502` mapping) |
| `src/clients/transform-client.ts` | `TransformClient`: the connection's virtual tables from the transform service |
| `src/virtual/overlay.ts` | Lays virtual tables over a description (pure) |
| `src/gateway/warehouse-gateway.ts` | `WarehouseGateway` interface: handlers depend only on this |
| `src/gateway/sql-warehouse-gateway.ts` | `Bun.sql` implementation: client cache, read-only transactions, catalog queries, `quoteIdentifier`, error mapping, virtual `query` and `check` (probe, `PREPARE` types, trial read, savepoints) |
| `src/http.ts` | `HttpError`, JSON responses, CORS headers, JSON body parsing |
| `src/config.ts` | Environment variables |
| `src/types.ts` | API types and sample limits |

## Tests

```sh
bun run check              # typecheck + lint + unit tests (no network, no database)
bun run test:integration   # against demo-warehouse and the running users service
bun test                   # both
```

| Suite | Needs | Covers |
|---|---|---|
| `tests/unit/` | Nothing | Laid out like `src/` (`handlers/`, `clients/`, `gateway/`, `virtual/`). The virtual view: overlay, `view` on description and data, the check endpoint's validation, the transform client, and the transform service being down. Config; routing (literal routes beat `{userId}`), CORS, `404`/`405`, error format; every endpoint's status codes and validation (sample limit bounds, bad fields, unknown and unsupported connections, upstream failures); the users client against a stubbed `fetch`; `quoteIdentifier` and the Bun.sql error mapping; OpenAPI match. Uses fakes from `tests/helpers/fakes.ts`. |
| `tests/integration/sql-warehouse-gateway.test.ts` | Postgres container | The real catalog description of `demo-warehouse` (schemas, tables, types, primary keys, column order); samples and value types; SQL-injection and case-mismatch names return not found; writes fail in the read-only transaction; unreachable host and unknown database map to `warehouse_unavailable` |
| `tests/integration/virtual-check.test.ts` | Postgres container | The check against `demo-warehouse`: names and types (including empty results and arrays); an unknown column, a cast failing on data, and duplicate names reported while the next query still runs; repeated checks; writes, data-modifying CTEs, and two statements rejected with the row count unchanged; virtual `query` rows and `422` |
| `tests/integration/server.test.ts` | Postgres container + users service | Health, list, describe, and sample through `Bun.serve` on a random port; CORS preflight; the virtual view with a fake transform service and the real warehouse |

Integration tests only read; they never modify the warehouse or touch the container. Each suite fails fast with a message saying what to start. `tests/helpers/setup-env.ts` loads `.env.example`, never your `.env`.

## Dependencies

There are no runtime dependencies. The dev packages are TypeScript, ESLint and typescript-eslint, `@eslint/js`, `globals` and `@types/bun`, at the same versions as the users service; see [/DEPENDENCIES.md](../../../DEPENDENCIES.md).
