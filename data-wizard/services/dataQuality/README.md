# Data Quality Service

> ## ⚠️ Not a secure service
> Data Wizard is a **proof of concept**. This service has **no authentication or authorization**. Any caller that can reach it can:
> - start checks, spending the connection owner's model credits;
> - read every stored result;
> - cause writes to the `data-wizard` database.
>
> Run it only on a developer machine, bound to `127.0.0.1`.

Checks a warehouse table or column for data quality issues and stores the results. The agent service's **Inspector** persona answers a fixed checklist using its warehouse tools. Its findings are mapped to a fixed **issue catalog**, scored from **0 (good) to 5 (bad)**, and saved in `data-wizard`. The Warehouse Explorer starts checks with a right-click **Evaluate** menu and colours columns from the stored results.

```mermaid
sequenceDiagram
  participant App as Explorer
  participant DQ as data quality service :4004
  participant W as warehouse service
  participant A as agent service
  participant DB as data-wizard
  App->>DQ: POST /data-quality/evaluate/table|column
  DQ->>W: description (table and column exist; column list)
  DQ->>A: POST /agent/session {persona: "inspector"}
  DQ->>A: WebSocket: checklist + catalog ids + JSON format
  A-->>DQ: JSON reply (malformed → "Fix your reply", up to 2×)
  DQ->>A: DELETE /agent/session/{id}
  DQ->>DB: one transaction: old active → stale; insert new; evaluation time
  DQ-->>App: {columns: [{column, status, issues}]}
  App->>DQ: GET /data-quality/results/{connectionId}?schema=&table= (when a table opens)
```

## API

The full contract is in [openapi.yaml](openapi.yaml) (OpenAPI 3.1.0). A unit test fails if the spec and the route table ever disagree.

| Method | Path | Success |
|---|---|---|
| GET | `/data-quality/health` | `200 {status, database, usersService, warehouseService, agentService}`, or `503` naming what's down |
| POST | `/data-quality/evaluate/table` | Body `{warehouseConnectionId, schema, table}`. `200 {warehouseConnectionId, schema, table, evaluatedAt, columns: [{column, status, issues}]}` for every column |
| POST | `/data-quality/evaluate/column` | Body `{…, column}`. The same result for one column |
| GET | `/data-quality/results/{warehouseConnectionId}` | `?schema=&table=` (optional; `table` needs `schema`), `?includeStale=true`. `200 {columns: [{schema, table, column, evaluatedAt, status, issues}]}` |

- Evaluate calls **wait for the result**, up to `DQ_TIMEOUT_MS` (120 s). A table check is one agent session and one prompt covering every column.
- **Errors:**
  - `400` validation;
  - `404` unknown connection, table, or column;
  - `409 agent_not_configured` (the owner has no saved key) or `evaluation_in_progress`;
  - `422 warehouse_not_supported` or `too_many_columns`;
  - `502` for an upstream service, an agent error, or `agent_output_invalid`;
  - `504 evaluation_timeout`.

  A failed or timed-out check stores nothing.

## How a check works
1. **Checks.** The service looks up the connection through the users service (its address must be Postgres; its owner's key and model are used) and confirms the table or column exists through the warehouse service.
2. **The agent conversation** (`agent-client.ts`):
   - It creates an Inspector session and opens its chat WebSocket.
   - It sends the prompt (`prompt.ts`): the SPEC checklist, the catalog ids, the columns, and the exact JSON format.
   - It reads the reply (`parse-reply.ts`), accepting plain JSON, a fenced block, or JSON with text around it.
   - When the reply is malformed it sends "Fix your reply" with the errors, up to `DQ_FIX_ATTEMPTS` times.
   - It always deletes the session, sending `cancel` first if an answer is still running.
3. **Scoring** (`scoring.ts`). Unknown ids are dropped and logged, and only the highest missing-value tier is kept. Names, descriptions, and weights always come from the catalog. `status` = min(5, sum of active weights).
4. **Saving** (`postgres-quality-repository.ts`), in one transaction:
   - the column's earlier `active` issues become `stale`;
   - new issues are inserted as `active`, except ids the user has marked `hidden` or `resolved` for that column;
   - the column's `evaluated_at` is recorded, even with no issues, so "checked and clean" (green) differs from "never checked".

**Colours** (shown by the app): `0` green, above 0 and below 5 yellow, `5` or more red.

## Issue catalog (`src/catalog.ts`)

| `issueId` | SPEC check | Weight |
|---|---|---|
| `status_high_cardinality` | Status column with excessive cardinality | 1.0 |
| `status_synonymous_values` | Several states that mean the same thing | 1.5 |
| `status_nonstandard` | States not industry standard / could be swapped | 0.5 |
| `email_invalid_format` | Entries fail the standard email regex | 1.5 |
| `missing_values_minor` / `_moderate` / `_severe` | Likely required, missing or empty above 0.01% / 0.1% / 1% (exclusive) | 0.5 / 1.0 / 2.0 |
| `should_split` | Should be split into several columns | 1.0 |
| `date_nonstandard_format` | Date not in an international standard format | 1.0 |
| `date_missing_timezone` | Date needs a time-zone offset | 0.5 |
| `money_not_two_decimals` | Money not stored with 2 decimal places | 1.0 |
| `money_missing_currency` | No currency column | 0.5 |
| `boolean_as_text` | Boolean stored as a string | 1.0 |
| `phone_nonstandard_format` | Phone not in an international format | 1.0 |
| `should_be_own_table` | Should be its own table (e.g. tags) | 1.5 |

## Storage (`data-wizard`)
- **`column_data_quality`**: one row per issue, with the user (the connection owner), connection, schema, table, column, `issue_id`, `problem_name`, `problem_description`, `issue_weight` (0–5), `attributes` (jsonb), `status` (`active`, `hidden`, `resolved`, or `stale`), and timestamps. Rows are deleted with the user or the connection.
- **`column_quality_evaluation`**: one row per checked column, with `evaluated_at`.

Both are defined in `scripts/dev/databases/sql/10-data-wizard-schema.sql`. Changing an issue to `hidden` or `resolved` has no UI yet.

## Run

```sh
./scripts/dev/services/data-quality/setup.sh
./scripts/dev/services/data-quality/run.sh   # http://127.0.0.1:4004/data-quality/health
```

The root `./setup.sh` and `./start.sh` include it, started after the agent service, and `./stop.sh` knows its port. From this folder: `bun run dev` or `bun run start`. Both load `.env.example`, then `.env`. `Bun.serve`'s idle timeout is raised so evaluate calls can wait the full `DQ_TIMEOUT_MS`.

## Configuration (`.env.example`)

| Variable | Default | Meaning |
|---|---|---|
| `DATA_QUALITY_HOST` / `DATA_QUALITY_PORT` | `127.0.0.1` / `4004` | Bind address and port (keep it local: not secure) |
| `CORS_ORIGIN` | `http://localhost:3000` | Browser origin allowed to call the API |
| `USERS_SERVICE_URL` / `WAREHOUSE_SERVICE_URL` / `AGENT_SERVICE_URL` | `:4001` / `:4002` / `:4003` | Upstream services |
| `UPSTREAM_TIMEOUT_MS` | `5000` | Timeout for ordinary upstream calls |
| `DQ_TIMEOUT_MS` | `120000` | Total time per check (`504` beyond) |
| `DQ_FIX_ATTEMPTS` | `2` | "Fix your reply" re-prompts before `502 agent_output_invalid` |
| `DQ_MAX_COLUMNS` | `40` | Most columns per table check (`422 too_many_columns` beyond) |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | `127.0.0.1` / `5432` / `admin` / `password` / `data-wizard` | Results database |

## Code layout

| File | Purpose |
|---|---|
| `src/server.ts` | Entry point: config, clients, repository, evaluator, `Bun.serve`, shutdown |
| `src/app.ts` | Route table, CORS, errors |
| `src/handlers/` | Health, evaluate (table and column), results |
| `src/evaluator.ts` | One check: lookups, conversation, fix loop, scoring, save, timeout, duplicate guard |
| `src/agent-client.ts` | Agent session and chat WebSocket client |
| `src/catalog.ts`, `src/scoring.ts`, `src/prompt.ts`, `src/parse-reply.ts` | Catalog, scoring, prompts, and reply parsing (pure) |
| `src/quality-repository.ts`, `src/postgres-quality-repository.ts` | Storage contract and `Bun.sql` implementation |
| `src/users-client.ts`, `src/warehouse-client.ts`, `src/upstream.ts` | Upstream HTTP clients |

## Tests

```sh
bun run check              # typecheck + lint + unit tests (no database, no model)
bun run test:integration   # against the running data-wizard database
```

| Suite | Needs | Covers |
|---|---|---|
| `tests/unit/` | Nothing | The catalog and scoring, prompts and parsing, and the agent conversation against a **fake agent service** (`tests/helpers/fake-agent.ts`: HTTP and WebSocket with scripted replies). That covers the fix loop, the timeout and `cancel`, session clean-up, and error frames. Also the endpoints with an in-memory repository (validation, 404/409/422, the duplicate guard, failed saves, results filters and `includeStale`), health, config, and the OpenAPI match (including the "not secure" notice). |
| `tests/integration/` | Postgres | The Postgres repository on `data-wizard`: stale rules, hidden and resolved suppression, evaluation markers, rollback, mixed-case names, cascades. Also the full HTTP path with the fake agent. |

Integration tests create temporary users and connections (`it-dq-…@data-wizard.test`) and delete them afterwards. `tests/helpers/setup-env.ts` loads `.env.example`, never your `.env`.

## Dependencies

No runtime dependencies: HTTP is `Bun.serve`, the other services are called with `fetch` and Bun's `WebSocket`, and Postgres is `Bun.sql`. Dev packages match the other services. See [/DEPENDENCIES.md](../../../DEPENDENCIES.md).
