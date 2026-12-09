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
| GET / PUT | `/users/agent-settings/{userId}` | `200 {userId, model, hasApiKey, apiKeyHint, updatedAt}`. PUT takes `{model, apiKey?}`; leaving out `apiKey` keeps the saved key. **The key is never returned.** |
| DELETE | `/users/agent-settings/{userId}/api-key` | `204`. Removes the key, keeps the model. |
| GET | `/users/agent-settings/{userId}/secret` | `200 {userId, model, apiKey}`. **Internal: for the agent service only**; `404` with no key, `409 api_key_unreadable` when the encryption key changed. |

### Agent settings and key encryption

```mermaid
flowchart LR
  app[App: Open Router Key form] -- "PUT {model, apiKey}" --> h[agent-settings handler]
  h -- "AES-256-GCM encrypt (Web Crypto)" --> db[(agent_settings:<br/>ciphertext, iv, hint)]
  agent[Agent service] -- GET …/secret --> h
  h -- decrypt --> agent
```

- Keys are encrypted with AES-256-GCM (`src/secret-box.ts`, Web Crypto built into Bun), with a new random 12-byte IV per save. Only the ciphertext, the IV, and a hint (the last 4 characters, for keys of 12 or more characters) are stored.
- The encryption key is `AGENT_SETTINGS_ENCRYPTION_KEY`. `bun install` (`scripts/dev/setup.sh`) writes a random one into `.env`, once. If it changes, saved keys can't be decrypted: `/secret` returns `409 api_key_unreadable` and the user saves the key again.
- `model` is 1–100 characters of letters, digits, and `. _ : / -`; `apiKey` is 1–512 characters with no whitespace. Both are trimmed.
- Like the rest of this POC there is no authentication, so `/secret` relies on the service staying bound to `127.0.0.1`. The app never calls it.

**Conventions:**
- JSON uses camelCase.
- IDs are UUIDs; a malformed one returns `400 invalid_id`.
- Errors look like `{ "error": { "code", "message", "field"? } }`, with these codes: `invalid_id`, `invalid_email`, `invalid_json`, `validation_failed`, `not_found`, `method_not_allowed`, `api_key_unreadable`, `internal_error`.
- `environment` is one of `demo`, `developer`, `test`, `production`.
- Every response carries CORS headers for `CORS_ORIGIN`, and `OPTIONS` returns `204`.
- `500` errors are logged server-side and never expose SQL to the caller.

## Run

```sh
bun install                                              # from the repository root: dependencies and .env files
bun start                                                # the database, every service, and the app
bun run --filter './data-wizard/services/users' dev   # or only this service: http://127.0.0.1:4001/users/health
```

It needs the `data-wizard` database, which `bun start` creates if it's missing.

From this folder: `bun run dev` (hot reload) or `bun run start`. Both load `.env.example`, then `.env` on top. `bun run dev` (and so `bun start`) also appends its output to `logs/dev.log` in this folder, which git ignores; it keeps earlier runs, so delete the file to start fresh.

## Configuration (`.env.example`)

| Variable | Default | Meaning |
|---|---|---|
| `USERS_HOST` / `USERS_PORT` | `127.0.0.1` / `4001` | Bind address and port; the app expects `http://localhost:4001` |
| `CORS_ORIGIN` | `http://localhost:3000` | Browser origin allowed to call the API |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | `127.0.0.1` / `5432` / `admin` / `password` / `data-wizard` | Database connection |
| `AGENT_SETTINGS_ENCRYPTION_KEY` | a dev-only placeholder | 32 bytes, base64. Encrypts saved agent API keys (OpenRouter keys). `setup.sh` replaces the placeholder in `.env` with a random key, once. |

The code has no defaults. A missing or invalid variable stops startup with an error naming it.

## Code layout

Follows the Service File Organization rule (`.claude/rules/backend.md`). `secret-box.ts` stays at the `src/` root: it is used by the server, the routes, and the agent-settings handler, not only by storage.

| Path | Purpose |
|---|---|
| `src/server.ts` | Entry point: config, repository, and `Bun.serve` |
| `src/app.ts` | Route table, path matching, `404`/`405`, CORS preflight, error responses |
| `src/handlers/*.ts` | One file per resource |
| `src/validation.ts` | UUID and email parameters, request body validation |
| `src/http.ts` | `HttpError`, JSON responses, CORS headers, JSON body parsing |
| `src/secret-box.ts` | AES-256-GCM encryption of saved API keys |
| `src/storage/repository.ts` | `UsersRepository` interface: handlers depend only on this |
| `src/storage/postgres-repository.ts` | SQL implementation; turns CHECK and foreign-key violations into `400`/`404` |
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
| `tests/unit/` | No | Laid out like `src/` (endpoint tests in `tests/unit/handlers/`). Config, routing, CORS, error format, every endpoint's status codes and validation (including agent settings: the key is never returned, model-only saves, `409` with a changed encryption key), key encryption (`secret-box.test.ts`), and the OpenAPI match. Uses an in-memory repository (`tests/helpers/in-memory-repository.ts`). |
| `tests/integration/` | Yes | The Postgres repository's SQL (round trips, case-insensitive email, cascades, a CHECK violation mapped to `400`, agent settings stored only as ciphertext) and real HTTP through `Bun.serve` on a random port |

Integration tests create temporary users (`it-…@data-wizard.test`) and delete them afterwards. They never modify the seed data and never touch the container. `tests/helpers/setup-env.ts` loads `.env.example`, never your `.env`.

## Dependencies

There are no runtime dependencies. The dev packages are TypeScript, ESLint and typescript-eslint, `@eslint/js`, `globals` and `@types/bun`, all at the same versions as the app; see [/DEPENDENCIES.md](../../../DEPENDENCIES.md).
