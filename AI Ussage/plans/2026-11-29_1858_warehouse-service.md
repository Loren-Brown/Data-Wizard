# Plan: Warehouse Service, App Integration, and Warehouse Explorer

- **Created:** 2026-11-29 18:58 PST. **Revised:** 2026-11-29 19:09 PST: the spec replaced PostgREST with the `pg` driver. 19:14 PST: the spec replaced `pg` with Bun's built-in `Bun.sql`.
- **Status:** IMPLEMENTED (approved 2026-11-29 19:16; implemented 19:32). The manual browser check is still to be done by the developer.
- **Source spec:** `data-wizard/services/warehouse/SPEC.md` (checked against root `SPEC.md` and `data-wizard/app/SPEC.md`)
- **Root SPEC phase:** "Warehouse Service"

---

## 1. High-Level Change Description

Build the **warehouse service**, a read-only Bun API that lets the app inspect a user's warehouses. It gets the user's warehouse connections from the **users service**, then connects straight to each warehouse with Bun's built-in Postgres client, **`Bun.sql`**, using the connection's stored `address` (a Postgres URI). Then add a `WarehouseClient` to the React app, add the service to the Status page, and replace the Explorer placeholder with a basic **Warehouse Explorer** view.

Only Postgres warehouses are supported for now. Trino transforms, data quality, and the "Show original" toggle come in later plans.

```mermaid
flowchart LR
  app[React app<br/>localhost:3000] -- "fetch JSON (CORS)" --> wh[warehouse service<br/>Bun.serve :4002]
  wh -- "GET /users/connections/{userId}<br/>GET /users/connection/{id}" --> us[users service<br/>:4001]
  us --> dwdb[(data-wizard DB)]
  wh -- "Bun.sql pool per address<br/>read-only transactions" --> demo[(demo-warehouse DB<br/>or any Postgres URI)]
```

**No database or container changes.** The demo connection's stored address (`postgresql://admin@127.0.0.1:5432/demo-warehouse`) already works with `Bun.sql` as it is, so the running Postgres container is used unchanged.

### Stack
- **`Bun.serve`** for HTTP and `fetch` for the users service, the same as the users service.
- **`Bun.sql`** for warehouse access, as the spec requires. It's the same native client the users service uses, so the service has **no runtime dependencies**.
- **Same dev tooling as the users service:** strict TypeScript, typescript-eslint, `bun test`, and `openapi.yaml` (3.1.0), which an OpenAPI-match test checks.
- **No shared code between services.** `http.ts`, `config.ts`, and the route matcher are copied from the users service and adapted. This keeps each service deployable on its own, as `backend.md` requires.

### Structure

```
data-wizard/services/warehouse/
├── SPEC.md                 # (yours)
├── README.md
├── openapi.yaml
├── package.json, tsconfig.json, eslint.config.js, bunfig.toml, .gitignore
├── .env.example            # WAREHOUSE_HOST, WAREHOUSE_PORT, CORS_ORIGIN, USERS_SERVICE_URL, timeouts
├── src/
│   ├── server.ts           # entry: config → clients → app → Bun.serve; closes pools on shutdown
│   ├── app.ts              # route table, matching (static segments before {params}), CORS, errors
│   ├── config.ts           # required env vars
│   ├── http.ts             # JSON responses, error format, CORS
│   ├── validation.ts       # UUID and request-body guards
│   ├── types.ts            # Warehouse, WarehouseDescription, Column, DataSample
│   ├── users-client.ts     # UsersClient interface + fetch implementation
│   ├── warehouse-gateway.ts    # WarehouseGateway interface: describe(address), sample(address, schema, table, limit)
│   ├── sql-warehouse-gateway.ts # Bun.sql implementation: pool cache, catalog queries, safe sampling
│   └── handlers/           # health, warehouses, description, data
├── test/                   # shared helpers: fake UsersClient, fake WarehouseGateway, fixtures
└── tests/
    ├── unit/*.test.ts      # no network, no database
    └── integration/*.test.ts   # Bun.sql gateway against demo-warehouse; full HTTP with the users service
scripts/dev/services/warehouse/   # setup.sh, run.sh, README.md
```

Handlers depend on two interfaces, `UsersClient` and `WarehouseGateway`. Unit tests use fakes for both, and the integration tests exercise the real `Bun.sql` code.

### API

The API is read-only. Responses are camelCase JSON, and errors use the users service's format: `{ "error": { "code", "message", "field"? } }`.

| Method | Path | Input | Success | Errors |
|---|---|---|---|---|
| GET | `/warehouse/health` | | `200 {status:"ok", usersService:"ok"}` | `503 {status:"unavailable", usersService:"unreachable"}` |
| GET | `/warehouse/{userId}` | | `200 {warehouses: Warehouse[]}` | `400`, `404` (unknown user), `502` |
| GET | `/warehouse/description/{warehouseConnectionId}` | | `200 WarehouseDescription` | `400`, `404`, `422`, `502` |
| POST | `/warehouse/data` | `{warehouseConnectionId, schema, table, sampleLimit?}` | `200 DataSample` | `400`, `404`, `422`, `502` |

**Shapes:**
- `Warehouse`: `{ warehouseConnectionId, name, environment }`. The address is never returned.
- `WarehouseDescription`: `{ warehouseConnectionId, name, environment, schemas: [{ name, tables: [{ name, kind: "table" | "view", columns: [{ name, type, nullable, primaryKey }] }] }] }`. Schemas and tables are sorted by name, and columns keep their table order.
- `DataSample`: `{ warehouseConnectionId, schema, table, sampleLimit, columns: string[], rows: object[] }`

**Behaviour details:**
- **Connection lookup:** every warehouse call first fetches the connection from the users service. Its `404` becomes `404`, and an unreachable users service returns `502 users_service_unavailable`.
- **Addresses:**
  - An address that isn't a `postgres://` or `postgresql://` URI returns `422 warehouse_not_supported`.
  - An unreachable warehouse, refused login, or unknown database returns `502 warehouse_unavailable`, with a short reason and without echoing the address or credentials.
- **Description:** a single catalog query (`pg_namespace`, `pg_class`, `pg_attribute`, `pg_index`) lists every table and view the connecting role can see in non-system schemas. It excludes `pg_*` and `information_schema`. `type` is the Postgres type name (`format_type`), e.g. `integer`, `text`, `numeric`.
- **Data:**
  - `schema` and `table` are first checked against the catalog; an unknown name returns `404`.
  - The service then runs `SELECT * FROM <schema>.<table> LIMIT $1`. Both identifiers are taken from the catalog row (not the request) and quoted by a small `quoteIdentifier` helper, which doubles embedded `"` and wraps the name in double quotes. The limit is a bound parameter. No request text is ever spliced into SQL.
  - `sampleLimit` defaults to `25` and must be an integer from 1 to 1000.
  - `columns` keeps the table's column order.
- **Values:** `Bun.sql` returns `bigint` and `numeric` values as strings, which avoids losing precision. Dates and timestamps become ISO strings, and `NULL` becomes `null`.
- **Safety:**
  - Every warehouse query runs inside `sql.begin("read only", …)`, with `SET LOCAL statement_timeout` from `.env`. Pools use `Bun.sql`'s `connectionTimeout`.
  - The service only runs catalog queries and the sample `SELECT`.
- **Pooling:** the service keeps one small `Bun.sql` client per distinct address (`max: 2`, `idleTimeout: 30` s), created on first use. All pools are closed on shutdown.
- **Health:** checks only the users service. Warehouses are per-user and can be offline independently, so a down warehouse doesn't make this service unhealthy.
- **Routing:** `/warehouse/health` and `/warehouse/data` are matched before `/warehouse/{userId}`.
- **CORS** works the same as in the users service.

### `.env.example` files

| File | Variable | Value |
|---|---|---|
| warehouse service | `WAREHOUSE_HOST` / `WAREHOUSE_PORT` | `127.0.0.1` / `4002` |
| | `CORS_ORIGIN` | `http://localhost:3000` |
| | `USERS_SERVICE_URL` | `http://127.0.0.1:4001` |
| | `UPSTREAM_TIMEOUT_MS` | `5000` (users service calls) |
| | `WAREHOUSE_CONNECT_TIMEOUT_MS` / `WAREHOUSE_STATEMENT_TIMEOUT_MS` | `5000` / `10000` |
| | `TEST_WAREHOUSE_ADDRESS` | `postgresql://admin@127.0.0.1:5432/demo-warehouse` (integration tests only) |
| app | `PUBLIC_WAREHOUSE_SERVICE_URL` | `http://localhost:4002` |

### App integration (`data-wizard/app`)

- **`services/warehouse/`:**
  - `types.ts` holds the `WarehouseClient` interface: `checkHealth()`, `listWarehouses(userId)`, `describeWarehouse(id)`, and `sampleData({warehouseConnectionId, schema, table, sampleLimit})`.
  - `http-warehouse-client.ts` throws `WarehouseServiceError` with the status and code. `checkHealth` never rejects.
  - `mock-warehouse-client.ts` holds a small fixture warehouse with one schema and two tables.
  - Each has a README and tests.
- **`ServicesContext`** gains `warehouseClient`. `main.tsx` creates the mock or HTTP client from `PUBLIC_USE_MOCK_SERVICES`, and `config.ts` reads `PUBLIC_WAREHOUSE_SERVICE_URL`.
- **Health is generalized** so that each service can report its own dependencies:
  - `ServiceHealth` becomes `{ status, dependencies: { name, state }[] }`.
  - The users client maps `database` to `[{ name: "Database", state }]`, and the warehouse client maps `usersService` to `[{ name: "Users service", state }]`. The users service is unchanged.
  - The Status row and the outage toast list every dependency.
  - The warehouse service is added to `MONITORED_SERVICES`.
- **Warehouse Explorer view** (`views/explorer/`), built with antd components only:
  - A **warehouse `Select`** lists the signed-in user's warehouses with their environment `Tag`.
  - On the left, a **`Tree`** of schemas and tables (views get a distinct icon) from `describeWarehouse`.
  - On the right, the selected table's **column `Table`**: name, type, nullable, and primary key.
  - A **"View data"** button loads a sample into a second `Table`, with a sample-size `InputNumber` (default 25).
  - Loading, empty ("No warehouses: add one in Connections"), and error states use `Spin`, `Empty`, and `Alert`. A warehouse that can't be reached shows the error and leaves the other warehouses selectable.
  - Out of scope: per-column data quality, the transform or "Show original" toggle, and Trino.

### Key design decisions (please confirm)

1. **The service connects directly with each connection's stored address,** with one cached `Bun.sql` client per address. It needs no extra config and no database changes.
2. **`POST /warehouse/data` instead of `GET` with a JSON body.** Browsers' `fetch` can't send a body with `GET`, and the spec's payload has no connection id, so the plan adds `warehouseConnectionId` to the body. The alternative is `GET /warehouse/data/{warehouseConnectionId}?schema=&table=&sampleLimit=`.
3. **The description is one normalized JSON** covering all non-system schemas, including views.
4. **Read-only safety:** read-only transactions, statement timeouts, catalog-checked names, quoted identifiers, and a bound limit.
5. **Health checks only the users service.** Warehouse reachability shows up per request instead.
6. **The health type is generalized** to a list of dependencies, which changes only the app, not the users service.

### Dependencies
- **None new.** There are no runtime packages: `Bun.serve`, `fetch`, and `Bun.sql` are all built in. The dev packages are the same as the users service's, at the same versions. The app uses antd components it already depends on.

---

## 2. Change Implementation Checklist

**Service**
- [x] Get approval for this plan, its decisions, and its test cases
- [x] Scaffold `data-wizard/services/warehouse` (package.json, tsconfig, eslint, bunfig, `.env.example`, `.gitignore`)
- [x] Write `openapi.yaml` (OpenAPI 3.1.0)
- [x] Write the unit and integration tests **before** the code (§3)
- [x] `config.ts`, `http.ts`, `validation.ts`, `types.ts`
- [x] `users-client.ts`, with a timeout and error mapping
- [x] `warehouse-gateway.ts` and `sql-warehouse-gateway.ts`: client cache, read-only transactions, `quoteIdentifier`, catalog query, sample query, error mapping
- [x] Handlers, `app.ts` (static routes before params), `server.ts` (graceful pool shutdown)
- [x] `scripts/dev/services/warehouse/setup.sh`, `run.sh`, README; **register in `SETUP.sh`** (after users, before frontend) and add the run line to its closing message; update `scripts/dev/README.md`
- [x] Service README: overview, mermaid diagram, endpoints (linking `openapi.yaml`), safety model, config, run and test steps, dependencies
- [x] Run lint, typecheck, unit tests, and integration tests (against the running Postgres container and users service)

**App**
- [x] Write the warehouse client tests and update the health tests **before** the code
- [x] `services/warehouse/` types, HTTP client, mock client, README
- [x] `config.ts` and the app `.env.example` (`PUBLIC_WAREHOUSE_SERVICE_URL`); `ServicesContext`; `main.tsx`; test helpers inject the mock warehouse client
- [x] Generalize `ServiceHealth`; update the users client, `useServiceHealth`, and `StatusView`; add the warehouse service to `MONITORED_SERVICES`
- [x] Write the Explorer view tests, then build the view
- [x] Update READMEs: views, health, the services overview, app config
- [x] Run the app's `bun run check`
- [ ] Manual check: start the users service, warehouse service, and app, then sign in as Loren. Check that the Status page shows both services healthy. In the Explorer, pick Demo Warehouse, browse the `employee`, `olympic`, and `movie` tables, and view a sample.

**Wrap-up**
- [x] Update `DEPENDENCIES.md` (warehouse service: no runtime dependencies, same dev packages) and the root README's run steps
- [x] Mark the plan IMPLEMENTED (browser check pending)

---

## 3. High-Level Test Change Description

| Suite | Where | Needs | Covers |
|---|---|---|---|
| Service unit | `services/warehouse/tests/unit/` | Nothing | Handlers with a fake `UsersClient` and `WarehouseGateway`, config, routing, CORS, the error format, validation, OpenAPI match |
| Service integration | `services/warehouse/tests/integration/` | Running Postgres container (+ users service for the HTTP test) | The `Bun.sql` gateway against `demo-warehouse`, and a full HTTP round trip |
| App warehouse client | `app/src/services/warehouse/tests/` | Nothing (`fetch` stubbed) | Requests, response mapping, errors, health |
| App health and Status | existing `services/health` and `views/status` tests | Nothing | Dependency list, both services, toasts |
| App Explorer | `app/src/views/explorer/tests/` | Nothing (mock client) | Select → tree → columns → sample |

### Proposed test cases (please confirm)

**Service: config and HTTP basics (unit)**
1. A missing or invalid required env var (e.g. a non-numeric port or timeout, or a non-URL `USERS_SERVICE_URL`) throws an error naming it.
2. CORS headers appear on every response, and `OPTIONS` returns `204`. An unknown path returns `404` and a wrong method returns `405`, both in the error format.
3. `/warehouse/health` and `/warehouse/data` are not treated as a `{userId}`.
4. A malformed UUID returns `400 invalid_id`, and invalid JSON returns `400 invalid_json`.

**Health (unit)**
5. Health returns `200` when the users service answers, and `503` with `usersService: "unreachable"` when it doesn't.

**List warehouses (unit)**
6. `GET /warehouse/{userId}` returns `warehouseConnectionId`, `name`, and `environment` for each connection, never the address. It returns an empty list for a user with no connections, `404` for an unknown user, and `502` when the users service is down.

**Description (unit, fake gateway)**
7. The description returns the gateway's schemas with the connection's name and environment. An unknown connection returns `404`.
8. A non-Postgres address returns `422 warehouse_not_supported`. A gateway connection failure returns `502 warehouse_unavailable`, and the message never contains the address.

**Data (unit, fake gateway)**
9. A valid request passes the schema, table, and limit to the gateway and returns `columns` and `rows`. `sampleLimit` defaults to 25.
10. A missing field, a `sampleLimit` of 0, 1001, 2.5, or `"10"`, or an empty `schema` or `table` returns `400` naming the field.
11. An unknown schema or table from the gateway returns `404`, and a non-Postgres address returns `422`.

**OpenAPI (unit)**
12. `openapi.yaml` is version 3.1.0, and its paths and methods exactly match the route table.

**Integration: Bun.sql gateway (demo-warehouse)**
13. The description has the `employee`, `olympic`, and `movie` schemas with their 7 tables, and no system schemas. `movie.movies.movie_id` is a non-nullable `integer` primary key, `employee.messy_employee_dataset.salary` is `text`, and `movie.ratings.timestamp` is `bigint`.
14. Sampling 5 rows of `olympic.noc_regions` returns 5 rows with columns `noc`, `region`, `notes`, in that order. `movie.ratings` returns `timestamp` and `rating` as strings.
15. Hostile names are rejected with not found and run no SQL. Examples: `movie.movies; DROP TABLE x`, `"movie"."movies"`, a quote character, and a real schema with a nonexistent table.
16. Queries are read-only: a write attempted inside the gateway's read-only transaction fails.
17. An unreachable address (a closed port) fails within the connect timeout as `warehouse_unavailable`.

**Integration: full HTTP (users service running)**
18. Start `Bun.serve` on a random port. Health returns `200`, Loren's warehouses include Demo Warehouse, and its description and a sample return `200`.

**App: warehouse client**
19. Each method uses the right method, URL, and body under `PUBLIC_WAREHOUSE_SERVICE_URL`. Errors throw `WarehouseServiceError` with the status and code. `checkHealth` returns `unavailable` on `503` or a network failure and never throws.

**App: health and Status**
20. The users service's `database` is shown as a "Database" dependency, and the warehouse service's as a "Users service" dependency. Both services are listed, and a warehouse outage shows one toast.

**App: Explorer**
21. The Explorer lists the user's warehouses with environment tags.
22. Selecting a warehouse shows the schema and table tree, and selecting a table shows its columns.
23. "View data" shows the sample rows. Changing the sample size re-requests with the new limit.
24. It shows the empty state when the user has no warehouses, and an error `Alert` when a warehouse is unavailable; other warehouses stay selectable.

## 4. Test Edge Case Summary
- **Routing:** static routes (`health`, `data`) vs. `/warehouse/{userId}`. Malformed and unknown UUIDs.
- **Sample limit:** default, both bounds (1 and 1000), 0, 1001, a non-integer, a numeric string.
- **Schema and table names:** SQL injection attempts, quoted names, mixed case, unknown schema, unknown table. All are checked against the catalog before any query runs.
- **Addresses:** non-Postgres schemes, unreachable hosts, wrong database names. The address is never shown in errors.
- **Upstream failures:** users service down or timing out; a warehouse refusing connections or hitting the statement timeout.
- **Value types:** `bigint`, `numeric`, `NULL`, and text-typed numbers in sample rows (the employee dataset).
- **Empty results:** a user with no connections; a table with zero rows.
- **Read-only:** a write attempted in a warehouse transaction is rejected. Also, `quoteIdentifier` is unit-tested with embedded quotes, mixed case, and spaces.
- **App states:** service unavailable, no warehouses, and switching warehouses or tables mid-load (a stale response must not overwrite the current selection).

## 5. Test Implementation Checklist
- [x] `test/` helpers: fake `UsersClient`, fake `WarehouseGateway`, description fixtures
- [x] Write cases 1–12 (service unit)
- [x] Write cases 13–18 (integration), with a clear failure message when Postgres or the users service isn't running
- [x] Write cases 19–24 (app); update the existing health and Status tests for the new health shape
- [x] Add test sections to the service, client, health, and Explorer READMEs

---

## 6. Spec Review (against `services/warehouse/SPEC.md`, root `SPEC.md`, `app/SPEC.md`)

**Covered:** the three interface routes, Postgres via `Bun.sql`, using the user's connections for the warehouse list, Bun with TypeScript, the full workflow through the Explorer view, and root SPEC "Update 'Service Health' developer app view."

**Discrepancies to resolve:**
1. **`warehouse/data/ get` with a JSON payload:** browsers can't send a `GET` body, and the payload doesn't say which warehouse to read. The plan uses `POST /warehouse/data` with `warehouseConnectionId` in the body (decision 2).
2. **There's no health endpoint in the spec.** `backend.md` requires one, so the plan adds `GET /warehouse/health`.
3. **`warehouse/{userId}` shares its first segment with the other routes.** It works with static-first matching, but you may prefer `warehouse/list/{userId}`.
4. **The spec's Data Source section still says "postgress via pg".** Its Tools section says `Bun.sql`, which the plan follows. You may want to update the Data Source line.
5. **The app SPEC's Warehouse Service section** lists a transform toggle and data quality metadata, and the Explorer section lists column quality and "Show original." These are deferred to the Data Quality and Trino plans.
6. **The root SPEC's tech stack still says Node + Express.** This is carried over from the users service plan.

---

## 7. Implementation Notes (2026-11-29 19:32)

- **Health adapter:** the users client keeps its own `{status, database}` result, renamed `UserServiceHealth`. `MONITORED_SERVICES` adapts each client's result to the generic `{status, dependencies}`, so the user client and its tests are unchanged.
- **Explorer:** the first warehouse opens automatically. Descriptions are tagged with their warehouse id, and samples with a request counter, so stale replies are ignored.
- **Not edited (on the edit-deny list):** the root `README.md` run steps and the root `SPEC.md` Warehouse Service checklist. The run steps are in `SETUP.sh`'s closing message and `scripts/dev/README.md`.
- **Results:** warehouse service 88 unit + 16 integration tests (against the running Postgres container and users service); users service 69; app 134. Typecheck and lint are clean in all three. The service was smoke-tested with curl via `run.sh`.

## 8. Revision: Explorer tree layout (2026-11-29 19:38, developer request)

- The tree's top level is now the user's warehouses (the dropdown is gone); each loads its description the first time it's expanded, with Retry on error.
- The left 1/3 holds an antd `DirectoryTree`; the right 2/3 holds the sample viewer (a Sample tab, loaded as soon as a table is selected, and a Columns tab).
- Both panels fill the page height and scroll on their own. `AppLayout` is now one viewport tall, with a scrolling flex-column content area.
- Mobile: selecting a table swaps the tree for the viewer; a right swipe (native touch events, at least 60px and mostly horizontal) or Back returns to the tree.
- App: 145 tests, typecheck and lint clean. A browser check on desktop and on a phone is still pending.
