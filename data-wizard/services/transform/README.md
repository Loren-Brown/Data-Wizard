# Transform Service

> ## ⚠️ Not a secure service
> Data Wizard is a **proof of concept**. This service has **no authentication or authorization**. Any caller that can reach it can:
> - start fixes, spending the connection owner's model credits;
> - approve, roll back, reset, and export any connection's transforms.
>
> Run it only on a developer machine, bound to `127.0.0.1`.

Fixes data quality issues with **virtual tables**. These are read-only `SELECT` queries over a warehouse's original tables. The agent service's `transformer` persona writes them, and they are stored in `data-wizard`. The warehouse is never written to.

A fix becomes a **draft** that the user can preview in the Explorer's Virtual mode, then **approve** or **roll back**. The warehouse service serves the virtual warehouse (`view=virtual`) by asking this service for the current virtual tables. Approved transforms can be exported as a **SQL script** or a **dbt project**.

```mermaid
sequenceDiagram
  participant App as Explorer
  participant T as transform service :4005
  participant DQ as data quality service
  participant W as warehouse service
  participant A as agent service
  participant DB as data-wizard
  App->>T: POST /transform/fix {connection, schema, table, column?}
  T->>DQ: active issues of the table
  T->>W: original description + sample
  T->>DB: current virtual versions (a fix edits them in place)
  T->>A: transformer session {outputSchema} + fix prompt
  A-->>T: {summary, tables: [{schema, name, mode, sql, primaryKey}]}
  T->>T: parse, validate names, compile source()/ref()/macros
  T->>W: POST /warehouse/virtual/check (PREPARE + trial read, read-only)
  Note over T,A: any error → repair prompt (TF_FIX_ATTEMPTS)
  T->>DB: save draft (change set + versions)
  T-->>App: draft {summary, tables} (no SQL)
  App->>W: description / data with view=virtual
  W->>T: GET /transform/virtual/{id} (compiled SQL)
  App->>T: approve / rollback / reset / export
```

## API

The full contract is in [openapi.yaml](openapi.yaml) (OpenAPI 3.1.0). A unit test fails if the spec and the route table ever disagree.

| Method | Path | Success |
|---|---|---|
| GET | `/transform/health` | `200 {status, database, usersService, warehouseService, dataQualityService, agentService}`, or `503` naming what's down |
| POST | `/transform/fix` | Body `{warehouseConnectionId, schema, table, column?}` → `201` the draft **ChangeSet** |
| GET | `/transform/changes/{id}` | `200 {draft, applied}`: applied change sets newest first |
| POST | `/transform/changes/{id}/approve` | `200` the applied ChangeSet; `409 no_draft` |
| POST | `/transform/changes/{id}/rollback` | `200 {rolledBack}`: the discarded draft, or else the latest applied change set; `409 nothing_to_roll_back` |
| DELETE | `/transform/changes/{id}` | `204` reset: every change set marked disabled |
| GET | `/transform/virtual/{id}` | `200 {tables: VirtualTable[]}`, with compiled SQL (`?draft=false` leaves the draft out). Used by the warehouse service. |
| GET | `/transform/export/{id}?format=sql\|dbt` | `200` file download; `409 nothing_to_export` |
| GET | `/transform/macros` | `200 {macros: [{name, parameters, description}]}` |

- **ChangeSet:** `{changeSetId, warehouseConnectionId, target: {schema, table, column}, issueIds, summary, status, tables: [{schema, name, virtualOf, mode, version, columns, primaryKey}], createdAt, appliedAt, rolledBackAt}`. It **never includes SQL**: the app shows only the summary.
- **Fix errors:**
  - `400` validation;
  - `404` unknown connection, table, or column;
  - `409` `draft_pending`, `fix_in_progress`, or `agent_not_configured`;
  - `422` `no_issues` (run Evaluate first) or `warehouse_not_supported`;
  - `502` an upstream failure, `agent_error`, or `transform_invalid` (still failing after the fix attempts);
  - `504 fix_timeout`.

  A failed or timed-out fix saves nothing.

## The model

- **A change set** is one fix, holding one or more **virtual table versions**:
  - `replace` swaps out the original table of the same name;
  - `new` adds a table, for example a split.
- **Names:** tables are stored by base name (`messy`) and served and exported as **`<table>_virtual`**, with `virtualOf` naming the replaced original.
- **Status:** `draft` → `applied` → `rolled_back`, or `draft` → `discarded`. There is **one draft per connection**, enforced by a partial unique index; a fix while one exists is `409 draft_pending`.
- **Current virtual tables:** for each table, the draft (in Virtual mode), else the newest applied version.
- **Editing in place:** a fix on an already-fixed table gives the agent the table's current template and asks for a complete replacement, saved as the next version. Version numbers count up per table and are never reused.
- **Rollback:**
  - with a draft, it discards the draft;
  - otherwise it undoes the **most recently applied** change set, so each table falls back to its previous version or the original, and the tables it added disappear.
- **Reset** sets `disabled = true` on every change set of the connection. They are kept as history but ignored everywhere.

## Virtual SQL: templates, macros, compiling

The agent writes `SELECT` templates with dbt-compatible placeholders (`src/compile/template.ts`):

| Placeholder | Becomes |
|---|---|
| `{{ source('employee', 'messy') }}` | `"employee"."messy"`: an original table, which must exist in the warehouse description when the fix is checked |
| `{{ ref('employee', 'departments') }}` | Another virtual table, applied or in the same reply. Compiled as a `WITH` step, or as `"employee"."departments_virtual"` in the SQL export. |
| `{{ text_to_boolean('t.remote_work') }}` | A **macro** from [`src/prompts/macros.yaml`](src/prompts/macros.yaml), expanded to plain SQL. Macros replace SQL functions, which a read-only warehouse can't create. |

The compiler (`src/compile/compiler.ts`):
- quotes every name itself;
- expands macros;
- orders refs into a `WITH` chain, refusing cycles and unknown names;
- rejects semicolons.

The result is **one self-contained `SELECT`**. The virtual endpoint compiles from the **current** templates on every read, so a `ref()` always uses the current version of the table it names.

## The fix, step by step (`src/changes/fixer.ts`)

1. **Guards:** one fix at a time per connection, and no fix while a draft exists.
2. **Lookups:**
   - the connection (users service; it must be Postgres, and the owner's key and model are used);
   - the original description and a sample of `TF_SAMPLE_ROWS` rows (warehouse service);
   - the **active** data quality issues of the table, or of the one column (data quality service), giving `422 no_issues` when there are none;
   - the current applied virtual versions.
3. **The conversation:**
   - a transformer session with the strict **output schema** (`src/prompts/output-schema.ts`);
   - the fix prompt (`src/prompts/fix.md`; see the prompts README);
   - each reply is **parsed** (`changes/parse-reply.ts`), **validated** against the warehouse and the current state (`changes/validate-reply.ts`: the target is returned as `replace`, names don't collide, primary keys are in the output), **compiled**, and **checked** through `POST /warehouse/virtual/check`;
   - current virtual tables that `ref()` a changed table are checked too;
   - every error goes back in one repair message (`src/prompts/repair.md`), up to `TF_FIX_ATTEMPTS` times.
4. **Save:** the change set and its versions are saved in one transaction. The columns and types come from the warehouse check.

The whole fix must finish within `TF_TIMEOUT_MS` (180 s); past it, the fix fails with `504 fix_timeout`, whichever attempt it is on, and the next fix for that warehouse can start. Only one fix runs per warehouse at a time (`409 fix_in_progress`), tracked in memory, so a service restart also clears it. The agent session is always deleted, after sending `cancel` if an answer is still running. Each fix logs one line, e.g. `[transform] fix employee.messy.status: draft with 2 table(s) in 41.3 s, 1 attempt(s)`.

## Export (`src/export/`)

Only **approved** tables are exported, never the draft. Every view is named `<table>_virtual` in the original table's schema.
- **`format=sql`:** `data-wizard-transforms-<date>.sql`. It has `CREATE SCHEMA IF NOT EXISTS` and `CREATE OR REPLACE VIEW "<schema>"."<table>_virtual" AS …` statements in dependency order, with macros expanded and refs pointing at the other exported views.
- **`format=dbt`:** `data_wizard_transforms-<date>.tar.gz`, packed with `Bun.Archive`. It holds:
  - `dbt_project.yml` and `models/sources.yml`;
  - one model per table, `models/<schema>/<schema>__<table>_virtual.sql`, configured with `alias = '<table>_virtual'`, keeping `source()` and macro calls, with refs rewritten to `ref('<schema>__<table>_virtual')`;
  - `models/schema.yml` with columns and types, and `unique` and `not_null` tests for single-column keys;
  - the macros used, in `macros/<name>.sql`;
  - a README.

## Storage (`data-wizard`)

The `transform_change_set` and `virtual_table_version` tables are defined in `scripts/dev/databases/sql/10-data-wizard-schema.sql`, and this service is their only writer. Rows are deleted with their user or connection.

## Tweaking the prompt

Everything the model reads from this service is in [`src/prompts/`](src/prompts/README.md), as plain text files: the messages, the example reply, and `macros.yaml`. Edit a file, run `bun run prompt:preview` to see exactly what is sent for an example table, and `bun run check` to catch a broken placeholder or macro. Under `bun run dev`, saving a file reloads the service. The transformer's system prompt belongs to the agent service (`data-wizard/services/agent/src/agent/transformer.ts`).

## Run

```sh
bun install                                              # from the repository root: dependencies and .env files
bun start                                                # the database, every service, and the app
bun run --filter './data-wizard/services/transform' dev   # or only this service: http://127.0.0.1:4005/transform/health
```

It needs the `data-wizard` database and the users, warehouse, agent, and data quality services. `bun stop` (`scripts/dev/stop.sh`) knows its port. From this folder: `bun run dev` or `bun run start`, which load `.env.example` and then `.env`. `Bun.serve`'s idle timeout is raised so a fix can wait the full `TF_TIMEOUT_MS`. `bun run dev` (and so `bun start`) also appends its output to `logs/dev.log` in this folder, which git ignores; it keeps earlier runs, so delete the file to start fresh.

## Configuration (`.env.example`)

| Variable | Default | Meaning |
|---|---|---|
| `TRANSFORM_HOST` / `TRANSFORM_PORT` | `127.0.0.1` / `4005` | Bind address and port (keep it local: not secure) |
| `CORS_ORIGIN` | `http://localhost:3000` | Browser origin allowed to call the API |
| `USERS_SERVICE_URL` / `WAREHOUSE_SERVICE_URL` / `AGENT_SERVICE_URL` / `DATA_QUALITY_SERVICE_URL` | `:4001` / `:4002` / `:4003` / `:4004` | Upstream services |
| `UPSTREAM_TIMEOUT_MS` | `5000` | Timeout for ordinary upstream calls (the warehouse check gets at least 60 s) |
| `TF_TIMEOUT_MS` | `180000` | Total time per fix (`504` beyond) |
| `TF_FIX_ATTEMPTS` | `2` | Repair messages before `502 transform_invalid` |
| `TF_SAMPLE_ROWS` / `TF_SAMPLE_VALUE_CHARS` | `20` / `60` | Sample rows sent to the agent, and the longest value |
| `TF_CHECK_ROWS` | `100` | Rows the warehouse check reads on trial |
| `TF_MAX_SQL_CHARS` | `20000` | Longest template per table |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | `127.0.0.1` / `5432` / `admin` / `password` / `data-wizard` | Change sets and versions |
| `TEST_WAREHOUSE_ADDRESS` | `postgresql://admin@127.0.0.1:5432/demo-warehouse` | Integration tests only (macros run read-only) |

## Code layout

Follows the Service File Organization rule (`.claude/rules/backend.md`).

| Path | Purpose |
|---|---|
| `src/server.ts` | Entry point: config, clients, repository, fixer, `Bun.serve`, shutdown |
| `src/app.ts`, `src/http.ts`, `src/validation.ts`, `src/config.ts`, `src/types.ts` | Route table and CORS (with `DELETE` and an exposed `Content-Disposition`), HTTP errors and file downloads, request validation, environment, shared types |
| `src/handlers/` | Health, fix, changes (list, approve, rollback, reset), virtual, export, macros |
| `src/changes/` | The fixer, reply parsing and validation, and presentation (change sets without SQL; virtual tables with compiled SQL) |
| `src/compile/` | The placeholder parser, macro expansion, and the compiler |
| `src/export/` | The SQL and dbt exports, and dependency ordering |
| `src/prompts/` | **Everything the model reads:** text templates, `macros.yaml`, the example reply, the output schema, and the code that fills them. See its README. |
| `src/clients/` | The users, warehouse (description, sample, check), data quality (active issues), and agent (transformer session and chat WebSocket) clients, and shared fetch helpers |
| `src/storage/` | The repository contract and its `Bun.sql` implementation |
| `scripts/preview-prompt.ts` | `bun run prompt:preview` |

## Tests

```sh
bun run check              # typecheck + lint + unit tests (no database, no model)
bun run test:integration   # data-wizard and demo-warehouse must be running
bun run prompt:preview     # print the prompt for an example table
```

| Suite | Needs | Covers |
|---|---|---|
| `tests/unit/` | Nothing | Laid out like `src/`:<br>- **`compile/`:** the placeholder parser (arguments with commas and quotes, syntax errors); the compiler (quoting, macros, the `WITH` chain in dependency order, shared refs, view style, cycles, unknown names, semicolons).<br>- **`prompts/`:** the templates' placeholders, `macros.yaml` validation, the fix and repair messages, the example reply (parses and compiles), the output schema.<br>- **`changes/`:** reply parsing, and the **fixer** against a **fake agent service** (`tests/helpers/fake-agent.ts`): the draft, the repair loop for compile, validation, and check errors, giving up, editing in place, dependents, guards, lookups, timeout and `cancel`.<br>- **`handlers/`:** approve, the rollback stack, a split rolled back, reset, the virtual endpoint, macros, health, CORS.<br>- **`export/`:** the SQL order and names; the dbt files, and the archive round-trip.<br>- **`clients/`:** the agent client's conversation against a fake agent socket: an abort during any attempt (first or repair) rejects that attempt and sends exactly one `cancel`, and a send after the abort rejects straight away.<br>- Config, the data quality client, the OpenAPI match (including the "not secure" notice), and the preview command. |
| `tests/integration/` | Postgres | The Postgres repository (round trips, the one-draft rule, edit in place, the rollback order, discarded version numbers not reused, reset, cascades). **Every macro run on real Postgres**, with bad inputs becoming NULL rather than errors. The full HTTP path (fix, virtual, approve, export, rollback). |

The integration tests create temporary users and connections (`it-tf-…@data-wizard.test`) and delete them afterwards. `tests/helpers/setup-env.ts` loads `.env.example`, never your `.env`.

## Dependencies

No runtime dependencies:
- **HTTP:** `Bun.serve`; the other services are called with `fetch` and Bun's `WebSocket`;
- **Postgres:** `Bun.sql`;
- **YAML:** `Bun.YAML`;
- **the dbt archive:** `Bun.Archive`.

Dev packages match the other services. See [/DEPENDENCIES.md](../../../DEPENDENCIES.md).
