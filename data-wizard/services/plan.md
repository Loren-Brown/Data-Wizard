# services - Initial Test Cases

Five stubbed Express + TypeScript services plus a shared `common` package. Each stub only
exposes a health route and a typed config; feature routes get their own test plans later.

| Service | Port | Purpose |
| --- | --- | --- |
| `agent` | 4001 | LLM agent (OpenAI SDK -> OpenRouter) |
| `trino` | 4002 | SQL function/view CRUD via `trino-client` |
| `user` | 4003 | Mock auth/session |
| `warehouse` | 4004 | Warehouse interface via `pg` |
| `data-quality` | 4005 | Data quality checks via `trino-client` |

## common (`@data-wizard/service-common`)
- [ ] `createServiceApp(name)` serves `GET /health` -> `200 {"status":"ok","service":name}`.
- [ ] Unknown routes return `404 {"error":"Not Found"}` as JSON.
- [ ] `createServiceApp` applies a `configure` callback so services can add routes.
- [ ] `parseConfig` coerces `PORT` from a string and applies the service default.
- [ ] `parseConfig` throws a readable error for an invalid `PORT`.

## Dependency health checks (approved 2026-11-22)
Services report the health of the containers they depend on, so a down container surfaces
as an error on the service's own `/health`.

| Service | Dependency checks |
| --- | --- |
| `warehouse` | `postgres` (`SELECT 1`) |
| `trino`, `data-quality` | `trino` (`GET $TRINO_URL/v1/info`, must not be `starting`) |
| `user` | `postgres` (`SELECT 1` on the `users` database, added 2026-11-22) |
| `agent` | none |

Contract: all checks pass -> `200 {"status":"ok","service","dependencies":{name:{"status":"ok","latencyMs"}}}`;
any check fails -> `503 {"status":"degraded","service","dependencies":{name:{"status":"down","error"}}}`.

### common
- [ ] `createServiceApp(name, { checks })` returns `200` `ok` with each dependency's `latencyMs` when all checks pass.
- [ ] Returns `503` `degraded` with the failing dependency's `error` message when a check throws.
- [ ] A check that exceeds the timeout is reported `down` with a "timed out" error.
- [ ] With no checks, `/health` still returns `200 {"status":"ok","service"}` plus an empty `dependencies` object.

### trino, data-quality
- [ ] `/health` is `ok` when `TRINO_URL` points at a server whose `/v1/info` reports `starting: false`.
- [ ] `/health` is `503 degraded` with a `trino` error when `TRINO_URL` is unreachable.

### warehouse
- [ ] `/health` is `ok` when the injected `query` succeeds and `503 degraded` with a `postgres` error when it throws.

## Users database (approved 2026-11-22)
Each service connects as its own Postgres role: `warehouse` as `warehouse_svc` (database
`warehouse` only) and `user` as `users_svc` (database `users` only). See
[../database/README.md](../database/README.md).

### user
- [x] Config defaults to database `users` and role `users_svc` (plus port 4003 and `PG*` host/port).
- [x] `/health` is `ok` when `SELECT 1` succeeds and `503 degraded` with `postgres: <error>` when it fails.
- [x] `GET /users` maps rows to `{ firstName, lastName, email, darkMode }`, and returns `503` when the query fails.
- [x] `GET /users/:email` returns the matching user (email passed as a query parameter), or `404 {"error":"User not found"}`.
- [x] The pg Pool constructs without connecting and targets the `users` database.

### warehouse
- [x] Config defaults to role `warehouse_svc`.

## Dark-mode preference (approved 2026-11-22)
### user
- [x] `GET /users/:email/preferences` returns `{darkMode, devMode}` for Loren, and `404` for an unknown email.
- [x] `PUT /users/:email/preferences` with `{darkMode: false}` or `{devMode: false}` updates only that field (`COALESCE`) and returns both preferences.
- [x] `PUT` returns `400` when neither preference is a boolean (without querying), `404` for an unknown email, and `503` when the query fails.

## Each service (agent, trino, user, warehouse, data-quality)
- [ ] `GET /health` returns `200` with that service's name.
- [ ] `loadConfig({})` returns the documented default port.
- [ ] Service-specific config defaults (for example `TRINO_URL`, `OPENROUTER_BASE_URL`, `PG*`) are applied.
- [ ] Client factories (OpenAI, Trino, pg Pool) construct without opening a network connection.
