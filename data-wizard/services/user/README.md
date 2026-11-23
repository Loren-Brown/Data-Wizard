# services/user

User service for the POC. It reads users from the Postgres `users` database
([`../../database`](../../database)). There's no auth yet; see "Future Features" in
[DEV_PLAN.md](../../../DEV_PLAN.md). Every user can see every warehouse schema.

## Status
User lookup, dark-mode preference read/update, and a `postgres` health check. A default user (Loren Brown, dark mode
on) is seeded by `database/users/seed.sql`.

## Configuration (`.env`)
| Variable | Default | Notes |
| --- | --- | --- |
| `PORT` | `4003` | |
| `SESSION_TTL_MINUTES` | `60` | Reserved for mock sessions. |
| `PGHOST` | `localhost` | |
| `PGPORT` | `5432` | Host port from `database/.env` (`POSTGRES_PORT`). |
| `PGDATABASE` | `users` | |
| `PGUSER` / `PGPASSWORD` | `users_svc` / `users_svc` | Role that can connect only to `users`, not `warehouse`. Password must match `USERS_SVC_PASSWORD` in `database/.env`. |

## Data model
Table `users`: `id` (serial PK), `first_name`, `last_name`, `email` (unique), `dark_mode`
and `dev_mode` (booleans, default `false`). Columns are snake_case in Postgres and camelCase
in the API. `dev_mode` controls whether the app shows the Status view.

## API
| Method | Path | Response |
| --- | --- | --- |
| `GET` | `/health` | `200` ok, or `503` degraded with a `postgres` error when the database is unreachable |
| `GET` | `/users` | `200 [{firstName, lastName, email, darkMode, devMode}]` sorted by email; `503 {"error":"Users database unavailable"}` |
| `GET` | `/users/:email` | `200 {firstName, lastName, email, darkMode, devMode}`; `404 {"error":"User not found"}`; `503` when the database is unavailable |
| `GET` | `/users/:email/preferences` | `200 {darkMode, devMode}`; `404`; `503` |
| `PUT` | `/users/:email/preferences` | Body with `darkMode` and/or `devMode` (booleans, zod-validated). Unset fields are left unchanged (`COALESCE`). `200 {darkMode, devMode}`; `400` for an invalid body; `404`; `503` |

## Modules
- `src/config.ts`: `loadConfig(env)`.
- `src/client.ts`: `createPool(config)` returns a lazy `pg.Pool` (2s connect timeout).
- `src/routes.ts`: `registerUserRoutes(app, query)` and `toUser(row)`. Emails are passed as query parameters, never interpolated.
- `src/app.ts`: `createApp(config, deps?)`. `deps.query` replaces the pool in tests; `src/index.ts` starts the server.

## Tests
`bun test` (see [../plan.md](../plan.md)).
