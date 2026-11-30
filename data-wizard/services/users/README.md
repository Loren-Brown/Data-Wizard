# Users Service

A small CRUD HTTP API over the local `data-wizard` Postgres database: user lookup, UI preferences, and warehouse connections. It's built on Bun's built-in HTTP server (`Bun.serve`) and Postgres client (`Bun.sql`), with **no runtime dependencies**.

**POC / dev only: there is no authentication.** Every caller is trusted, and the service binds to `127.0.0.1` by default.

```mermaid
flowchart LR
  app[React app<br/>localhost:3000] -- "JSON + CORS" --> app_ts[app.ts<br/>router, CORS, errors]
  subgraph users service :4001
    app_ts --> handlers[handlers/*<br/>validation]
    handlers --> repo[UsersRepository]
    repo --> pg[postgres-repository.ts<br/>Bun.sql]
  end
  pg --> db[(data-wizard)]
```

## API

The full contract is in [openapi.yaml](openapi.yaml) (OpenAPI 3.1.0). A unit test fails if the spec and the route table ever disagree.

| Method | Path | Success |
|---|---|---|
| GET | `/users/health` | `200 {status, database}`, or `503` if the database is unreachable |
| GET | `/users/user/{email}` | `200 {userId, firstName, lastName, email}` |
| GET / POST | `/users/app-preferences/{userId}` | `200 {userId, darkMode, devMode}` (POST merges a partial update) |
| GET | `/users/connections/{userId}` | `200 {connections: [...]}` |
| POST | `/users/connection` | `201 {id, userId, name, environment, address}` |
| GET / PUT / DELETE | `/users/connection/{connectionId}` | `200` / `200` / `204` |

**Conventions:**
- JSON uses camelCase.
- IDs are UUIDs; a malformed one returns `400 invalid_id`.
- Errors look like `{ "error": { "code", "message", "field"? } }`, with these codes: `invalid_id`, `invalid_email`, `invalid_json`, `validation_failed`, `not_found`, `method_not_allowed`, `internal_error`.
- `environment` is one of `demo`, `developer`, `test`, `production`.
- Every response carries CORS headers for `CORS_ORIGIN`, and `OPTIONS` returns `204`.
- `500` errors are logged server-side and never expose SQL to the caller.

## Run

```sh
./scripts/dev/databases/setup.sh          # Postgres must be running
./scripts/dev/services/users/setup.sh     # bun install, create .env
./scripts/dev/services/users/run.sh       # http://127.0.0.1:4001/users/health
```

From this folder: `bun run dev` (hot reload) or `bun run start`. Both load `.env.example`, then `.env` on top.

## Configuration (`.env.example`)

| Variable | Default | Meaning |
|---|---|---|
| `USERS_HOST` / `USERS_PORT` | `127.0.0.1` / `4001` | Bind address and port; the app expects `http://localhost:4001` |
| `CORS_ORIGIN` | `http://localhost:3000` | Browser origin allowed to call the API |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | `127.0.0.1` / `5432` / `admin` / `password` / `data-wizard` | Database connection |

The code has no defaults. A missing or invalid variable stops startup with an error naming it.

## Code layout

| File | Purpose |
|---|---|
| `src/server.ts` | Entry point: config, repository, and `Bun.serve` |
| `src/app.ts` | Route table, path matching, `404`/`405`, CORS preflight, error responses |
| `src/handlers/*.ts` | One file per resource |
| `src/validation.ts` | UUID and email parameters, request body validation |
| `src/http.ts` | `HttpError`, JSON responses, CORS headers, JSON body parsing |
| `src/repository.ts` | `UsersRepository` interface: handlers depend only on this |
| `src/postgres-repository.ts` | SQL implementation; turns CHECK and foreign-key violations into `400`/`404` |
| `src/config.ts` | Environment variables |
| `src/types.ts` | API types |

## Tests

```sh
bun run check              # typecheck + lint + unit tests (no database)
bun run test:integration   # against the running data-wizard database
bun test                   # both
```

| Suite | Needs DB | Covers |
|---|---|---|
| `tests/unit/` | No | Config, routing, CORS, error format, every endpoint's status codes and validation, and the OpenAPI match. Uses an in-memory repository (`test/in-memory-repository.ts`). |
| `tests/integration/` | Yes | The Postgres repository's SQL (round trips, case-insensitive email, cascades, a CHECK violation mapped to `400`) and real HTTP through `Bun.serve` on a random port |

Integration tests create temporary users (`it-…@data-wizard.test`) and delete them afterwards. They never modify the seed data and never touch the container. `test/setup-env.ts` loads `.env.example`, never your `.env`.

## Dependencies

There are no runtime dependencies. The dev packages are TypeScript, ESLint and typescript-eslint, `@eslint/js`, `globals` and `@types/bun`, all at the same versions as the app; see [/DEPENDENCIES.md](../../../DEPENDENCIES.md).
