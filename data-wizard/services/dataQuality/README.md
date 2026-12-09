# Data Quality Service

> ## ⚠️ Not a secure service
> Data Wizard is a **proof of concept**. This service has **no authentication or authorization**. Any caller that can reach it can:
> - start checks, spending the connection owner's model credits;
> - read every stored result;
> - cause writes to the `data-wizard` database.
>
> Run it only on a developer machine, bound to `127.0.0.1`.

Checks a warehouse table or column for data quality issues and stores the results. The agent service's **Inspector** persona answers a fixed checklist. Each prompt already carries the table schema, a data sample, and two ready-made profiling queries, and the reply format is enforced with structured output. Wide tables are split into batches that run in parallel. Its findings are mapped to a fixed **issue catalog**, scored from **0 (good) to 5 (bad)**, and saved in `data-wizard`. The Warehouse Explorer starts checks with a right-click **Evaluate** menu and colours columns from the stored results.

```mermaid
sequenceDiagram
  participant App as Explorer
  participant DQ as data quality service :4004
  participant W as warehouse service
  participant A as agent service
  participant DB as data-wizard
  App->>DQ: POST /data-quality/evaluate/table|column
  DQ->>W: description (table and column exist; column list)
  DQ->>W: POST /warehouse/data (sample, once per check)
  par each batch of ≤ DQ_BATCH_COLUMNS columns (≤ DQ_CONCURRENCY at once)
    DQ->>A: POST /agent/session {persona: "inspector", outputSchema}
    DQ->>A: WebSocket: schema + sample + query 1 + query 2 + steps + catalog ids
    A->>A: runs query 1 and 2 in one turn (parallel tool calls), then answers
    A-->>DQ: done {finalOutput (structured JSON), usage}
    DQ->>A: DELETE /agent/session/{id}
  end
  DQ->>DB: one transaction for all batches: old active → stale; insert new; evaluation time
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

- Evaluate calls **wait for the result**, up to `DQ_TIMEOUT_MS` (120 s), shared by all of a check's batches. A table check runs one agent session per batch of `DQ_BATCH_COLUMNS` columns, at most `DQ_CONCURRENCY` at once.
- **Errors:**
  - `400` validation;
  - `404` unknown connection, table, or column (also when the sample reports the table gone);
  - `409 agent_not_configured` (the owner has no saved key) or `evaluation_in_progress`;
  - `422 warehouse_not_supported` or `too_many_columns`;
  - `502` for an upstream service, an agent error, or `agent_output_invalid`;
  - `504 evaluation_timeout`.

  A failed or timed-out check stores nothing.

## How a check works
1. **Checks and the sample.** The service looks up the connection through the users service (its address must be Postgres; its owner's key and model are used) and confirms the table or column exists through the warehouse service. It then reads a **data sample** once (`POST /warehouse/data`, `DQ_SAMPLE_ROWS` rows).
2. **Batches** (`evaluation/batches.ts`). The columns are split into batches of `DQ_BATCH_COLUMNS`. The batches run in parallel, at most `DQ_CONCURRENCY` at once. A column check is one batch. If one batch fails, the others are cancelled. Every batch is waited for, so each closes its session, and then the first error is returned.
3. **The agent conversation, per batch** (`evaluation/conversation.ts`, `clients/agent-client.ts`):
   - It creates an Inspector session with an **`outputSchema`** (`prompts/output-schema.ts`). The agent service makes it a strict `json_schema` structured output, so the model provider enforces the reply's shape. Column names and issue ids are enums, and attributes are `{name, value}` string pairs.
   - It sends the prompt (`prompts/evaluation.md`, filled by `prompts/build-prompt.ts`), which contains:
     - the **whole table's schema**, so table-level checks such as a missing currency column can see every column;
     - the batch's columns;
     - the **sample** for those columns, with values cut to `DQ_SAMPLE_VALUE_CHARS`;
     - **two profiling queries** from `prompts/queries/`, filled with quoted names by `prompts/build-queries.ts`: query 1 gives rows, nulls, blanks, and distinct values per column; query 2 gives the 5 most common values per column;
     - the **steps**: run query 1 and query 2 together in one turn (the Inspector has parallel tool calls on), run at most one more query only if a check is still undecided, then answer;
     - the catalog and a compact example reply.
   - The reply lists only columns **with issues**, with the rest in `clean`, and at most 3 examples per issue. `evaluation/parse-reply.ts` checks that every column appears exactly once and decodes attribute values from JSON text. It also accepts plain JSON, a fenced block, or JSON with text around it, for models that ignore structured output.
   - When the reply is still malformed, it sends "Fix your reply" with the errors, up to `DQ_FIX_ATTEMPTS` times (default 1).
   - It always deletes the session, sending `cancel` first if an answer is still running.
4. **Scoring** (`evaluation/scoring.ts`). The batches' findings are merged. Unknown ids are dropped and logged, and only the highest missing-value tier is kept. Names, descriptions, and weights always come from the catalog. `status` = min(5, sum of active weights).
5. **Saving** (`storage/postgres-quality-repository.ts`), in one transaction for the whole check:
   - the column's earlier `active` issues become `stale`;
   - new issues are inserted as `active`, except ids the user has marked `hidden` or `resolved` for that column;
   - the column's `evaluated_at` is recorded, even with no issues, so "checked and clean" (green) differs from "never checked".

## Speed and logging

A batch usually takes **two model requests**: one turn that runs both queries, then the answer. Batches run at the same time. Each check that reaches the agent logs one line, whether it succeeds or fails:

```
[data-quality] employee.messy (3 columns): ok in 6.2 s, 1 batch; batch 1 [status, email, remote_work]: 2 requests, 2 tool calls, 0 fixes, 5120 in / 410 out tokens, first frame 1.4 s, 6.1 s
```

- **Requests and tokens** come from the agent's `done.usage`; `?` means the agent service didn't report them.
- **First frame** is the time from sending the prompt to the agent's first reply frame.
- More requests than about 3, or several fixes, mean the model is exploring or ignoring the format. Try a different model, or lower `DQ_BATCH_COLUMNS`.

**Colours** (shown by the app): `0` green, above 0 and below 5 yellow, `5` or more red.

## Issue catalog (`src/prompts/catalog.yaml`)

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
bun install                                              # from the repository root: dependencies and .env files
bun start                                                # the database, every service, and the app
bun run --filter './data-wizard/services/dataQuality' dev   # or only this service: http://127.0.0.1:4004/data-quality/health
```

It needs the `data-wizard` database and the users, warehouse, and agent services. `bun stop` (`scripts/dev/stop.sh`) knows its port. From this folder: `bun run dev` or `bun run start`. Both load `.env.example`, then `.env`. `Bun.serve`'s idle timeout is raised so evaluate calls can wait the full `DQ_TIMEOUT_MS`. `bun run dev` (and so `bun start`) also appends its output to `logs/dev.log` in this folder, which git ignores; it keeps earlier runs, so delete the file to start fresh.

## Configuration (`.env.example`)

| Variable | Default | Meaning |
|---|---|---|
| `DATA_QUALITY_HOST` / `DATA_QUALITY_PORT` | `127.0.0.1` / `4004` | Bind address and port (keep it local: not secure) |
| `CORS_ORIGIN` | `http://localhost:3000` | Browser origin allowed to call the API |
| `USERS_SERVICE_URL` / `WAREHOUSE_SERVICE_URL` / `AGENT_SERVICE_URL` | `:4001` / `:4002` / `:4003` | Upstream services |
| `UPSTREAM_TIMEOUT_MS` | `5000` | Timeout for ordinary upstream calls |
| `DQ_TIMEOUT_MS` | `120000` | Total time per check (`504` beyond) |
| `DQ_FIX_ATTEMPTS` | `1` | "Fix your reply" re-prompts per batch before `502 agent_output_invalid` (structured output makes these rare) |
| `DQ_MAX_COLUMNS` | `40` | Most columns per table check (`422 too_many_columns` beyond) |
| `DQ_SAMPLE_ROWS` | `20` | Sample rows sent to the agent (1–100) |
| `DQ_SAMPLE_VALUE_CHARS` | `60` | Longest sample or top value sent (10–500; longer text is cut with `…`) |
| `DQ_BATCH_COLUMNS` | `8` | Most columns per agent session (1–40) |
| `DQ_CONCURRENCY` | `3` | Most agent sessions at once per check (1–10). Each is a separate model run, so this multiplies requests per second to the model provider. |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | `127.0.0.1` / `5432` / `admin` / `password` / `data-wizard` | Results database |

## Tweaking the prompt

Everything the model reads from this service is in [`src/prompts/`](src/prompts/README.md), as plain text files:
- the messages: `evaluation.md`, `sample.md`, `sample-empty.md`, `fix.md`;
- the example reply: `example-reply.json`;
- the checks and their weights: `catalog.yaml`;
- the two queries: `queries/*.sql`.

Edit a file, then run `bun run prompt:preview` to see exactly what is sent for an example table, and `bun run check` to catch a broken placeholder or catalog entry. Under `bun run dev`, saving a file reloads the service. That README lists every placeholder and the rules for safe edits.

## Code layout

| Path | Purpose |
|---|---|
| `src/server.ts` | Entry point: config, clients, repository, evaluator, `Bun.serve`, shutdown |
| `src/app.ts`, `src/http.ts`, `src/validation.ts`, `src/config.ts`, `src/types.ts` | Route table and CORS, HTTP errors, request validation, environment, shared types |
| `src/handlers/` | Health, evaluate (table and column), results |
| `src/prompts/` | **Everything the model reads:** text templates, `catalog.yaml`, the SQL queries, the output schema, and the code that fills them. See its README. |
| `src/evaluation/evaluator.ts` | One check: lookups and sample, batches, merge, scoring, save, timeout, duplicate guard |
| `src/evaluation/batches.ts` | Splits columns into batches and runs them with a concurrency limit (first failure aborts the rest) |
| `src/evaluation/conversation.ts` | One batch's conversation: the prompt, then fix attempts |
| `src/evaluation/parse-reply.ts`, `src/evaluation/scoring.ts` | Reading and checking the reply; catalog issues and the 0–5 status (pure) |
| `src/evaluation/timing.ts` | Per-batch stats and the timing line |
| `src/clients/` | The users, warehouse (description and sample), and agent (session and chat WebSocket) clients, and shared fetch helpers |
| `src/storage/` | Storage contract and its `Bun.sql` implementation |
| `scripts/preview-prompt.ts` | `bun run prompt:preview` |

## Tests

```sh
bun run check              # typecheck + lint + unit tests (no database, no model)
bun run test:integration   # against the running data-wizard database
bun run prompt:preview     # print the prompt for an example table
```

| Suite | Needs | Covers |
|---|---|---|
| `tests/unit/` | Nothing | Laid out like `src/`. **`prompts/`:** templates and placeholders, the catalog file and its validation, the messages (sample, queries, steps, compact reply), query quoting, the example reply, and the output schema (enums, strict objects). **`evaluation/`:** scoring, reply parsing (name/value attributes, each column once), batch splitting and concurrency (order, limit, cancel on first failure), and the agent conversation against a **fake agent service** (`tests/helpers/fake-agent.ts`: HTTP and WebSocket with scripted replies). That covers the fix loop, the timeout and `cancel`, session clean-up, and error frames. Also the endpoints with an in-memory repository (validation, 404/409/422, the duplicate guard, failed saves, results filters and `includeStale`), parallel batches (one save, the whole-table schema in each prompt, a failing batch cancelling the rest, a timeout across batches), the timing line, health, config, the OpenAPI match (including the "not secure" notice), and the preview command. |
| `tests/integration/` | Postgres | The Postgres repository on `data-wizard`: stale rules, hidden and resolved suppression, evaluation markers, rollback, mixed-case names, cascades. The profiling queries on a temporary table with awkward names and mixed types, wrapped the way `getData` wraps them. Also the full HTTP path with the fake agent, across two parallel batches. |

Integration tests create temporary users and connections (`it-dq-…@data-wizard.test`) and delete them afterwards. `tests/helpers/setup-env.ts` loads `.env.example`, never your `.env`.

## Dependencies

No runtime dependencies: HTTP is `Bun.serve`, the other services are called with `fetch` and Bun's `WebSocket`, and Postgres is `Bun.sql`. Dev packages match the other services. See [/DEPENDENCIES.md](../../../DEPENDENCIES.md).
