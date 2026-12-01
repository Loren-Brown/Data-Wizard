# Plan: Transform Service and Virtual Warehouse

- **Created:** 2026-11-30 14:10 PST · **Revised:** 2026-11-30 (decisions; see §8) · 2026-11-30 (`_virtual` shown everywhere) · 2026-11-30 (table schema)
- **Status:** IMPLEMENTED (2026-11-30). A manual check with a real OpenRouter key is pending; see §9.
- **Source:** `data-wizard/services/transform/SPEC.md`, and the developer's decisions in conversation (2026-11-30):
  - the warehouse stays fully read-only;
  - virtual views are `SELECT`s plus macros;
  - the transform service owns every transform write, and the warehouse service gets the virtual definitions from the transform service (never from `data-wizard` directly);
  - one Original/Virtual master toggle;
  - drafts with approve and rollback;
  - a fix edits the existing virtual table instead of stacking on it;
  - slow agent runs are acceptable;
  - export as both a SQL script and a dbt project;
  - the data quality service doesn't evaluate virtual tables.
- **Checked against:** root `SPEC.md` (Basic Agentic transform generator, SQL Functions and Views, Transform export), the app SPEC, and the warehouse, agent, and data quality SPECs.
- **Follows:** `.claude/rules/backend.md` (Service File Organization, registration in `setup.sh` and `start.sh`) and the data quality service's patterns (prompt folder, fake agent, fix loop).

> **Not a secure service.** Data Wizard is a proof of concept. Like the others, the transform service has **no authentication**. Any local caller can start a fix (spending the connection owner's model credits), approve, roll back, reset, or export. It must run only on a developer machine, bound to `127.0.0.1`. The README and OpenAPI description say so.

---

## 1. High level change description

### What the user gets
In the Warehouse Explorer:
- **Fix:** right-click a table or column that has data quality issues and choose **Fix**. The agent writes a virtual version of the table that fixes the issues.
- **Toggle:** one master **Original / Virtual** toggle switches the schema tree and the data sample between the real warehouse and the virtual one.
- **Draft:** a fix arrives as a **draft**, shown in Virtual mode with **Approve** and **Rollback** buttons in the tree. The user never sees SQL, only a short summary of what changed.
- **Rollback:** an approved change can be rolled back later.
- **Reset** clears every virtual table for the warehouse.
- **Export** downloads the approved transforms as a SQL script or a dbt project.
- **Virtual mode looks different** (decision 6): the Explorer's panels take a tinted background and border from the antd theme, with a "Virtual warehouse" tag next to the toggle. Telling individual changes apart is left for later.

The source warehouse is never written to.

### How it works

```mermaid
sequenceDiagram
  participant App as Explorer
  participant T as transform service :4005
  participant DQ as data quality service
  participant A as agent service
  participant W as warehouse service
  participant DB as data-wizard
  App->>T: POST /transform/fix {connection, schema, table, column?}
  T->>DQ: GET results (active issues for the table)
  T->>W: description (original) + sample
  T->>DB: current virtual state (applied change sets)
  T->>A: session {persona: "transformer", outputSchema} + fix prompt
  A-->>T: {summary, tables: [{schema, name, mode, sql, primaryKey}]}
  T->>T: compile: {{ source() }}, {{ ref() }}, macros → self-contained SQL
  T->>W: POST /warehouse/virtual/check (PREPARE + trial read, read-only)
  Note over T,A: compile or check errors → "fix your SQL" re-prompt (TF_FIX_ATTEMPTS)
  T->>DB: save draft change set
  T-->>App: draft {summary, tables (no SQL shown)}
  App->>W: GET description?view=virtual / POST data {view: "virtual"}
  W->>T: GET /transform/virtual/{connection} (applied + draft, compiled SQL)
  W->>W: overlay, or run SELECT * FROM (compiledSql) q LIMIT n read-only
  App->>T: approve / rollback / reset / export
```

### The model: change sets and virtual table versions
- **A change set** is one fix. It holds one or more virtual tables:
  - `replace` overrides an original table under the same name;
  - `new` adds a table, for example one split out of the original.
- **Status:** `draft` → `applied` → (`rolled_back`), or `draft` → `discarded`.
- **The virtual warehouse** is the original warehouse with, for each `(schema, table)`, the newest version from the **applied** change sets layered on top. In Virtual mode the **draft** goes over that.
- **Editing in place** (decision 5): when a fixed table is fixed again, the agent gets its **current** virtual SQL and returns a full replacement. That becomes a new version of the same virtual table; nothing is stacked.
- **One draft per connection.** A new fix is refused (`409 draft_pending`) until the draft is approved or rolled back.
- **Rollback:**
  - On a **draft**, it discards the draft.
  - With no draft, it rolls back the **most recently applied** change set (an undo stack). Each table returns to its previous version, or to the original table, and tables the change set created disappear.
- **Names** (decision 4): every virtual table is shown and exported as **`<table>_virtual`**, everywhere. Change sets store the base name (`messy`). The transform service adds the postfix (`VIRTUAL_SUFFIX = "_virtual"`, one constant) when it serves virtual tables, and returns `virtualOf: "messy"` for `replace` tables. In Virtual mode the Explorer therefore lists `employee.messy_virtual` **in place of** `employee.messy`, plus any new `<name>_virtual` tables; untouched tables keep their names. The frontend can hide the postfix later.
- **Reset** (decision 8) marks every change set for the connection `disabled = true`, so they are kept as history. Disabled change sets are ignored everywhere: in the virtual state, rollback, export, and the one-draft rule.

### Virtual SQL: templates, macros, and compiling
The agent writes `SELECT` templates with dbt-compatible placeholders:
- `{{ source('employee', 'messy') }}`: a real table, which must exist in the warehouse description;
- `{{ ref('employee', 'departments') }}`: another virtual table, applied or in the same change set;
- `{{ text_to_boolean('t.remote_work') }}`: a macro from `prompts/macros.yaml`, expanded to plain SQL. This is how "functions" work without `CREATE FUNCTION`.

The compiler (`src/compile/`):
- parses the placeholders and checks every source name against the description and every ref against the virtual state;
- expands macros, then quotes names itself;
- turns refs into a chain of `WITH` steps in dependency order, refusing cycles.

The result is **one self-contained `SELECT`** per virtual table. That is stored and sent to the warehouse service, which only wraps and runs it.

### The check
`POST /warehouse/virtual/check` runs each compiled query in a **read-only** transaction, each under its own savepoint, and never writes anything:
- `PREPARE` validates the query and reads `pg_prepared_statements.result_types` for each column's type (checked on Postgres 18 in a read-only transaction);
- a trial read of `TF_CHECK_ROWS` rows (default 100) catches errors that only happen on data, such as a bad cast;
- the column names come from a one-row probe: `SELECT x.* FROM (SELECT 1) AS one LEFT JOIN LATERAL (<query>) AS x ON true LIMIT 1`, which always returns a row (Phase 0 confirms this);
- failures come back as the Postgres message, which the transform service sends to the agent in a fix re-prompt.

### Who calls whom
- **The transform service** calls the users, warehouse, data quality, and agent services, and is the only writer of the transform tables in `data-wizard`.
- **The warehouse service** calls the transform service **only** for `view=virtual` reads. Its own health doesn't depend on the transform service, so it starts before it and stays healthy without it; virtual reads return `502 transform_service_unavailable` when it's down.
- The two services call each other, but for different things: the transform service uses the warehouse's check, describe, and sample endpoints, and the warehouse service uses the transform's virtual endpoint. Neither call needs the other to answer first, so this can't deadlock. Health checks don't form a cycle.

### Agent service: a `transformer` persona (decision 1)
The Inspector's instructions are about checking data and running the given queries, not writing SQL. A new `transformer` persona will:
- act as a careful SQL engineer;
- write only `SELECT` templates;
- test its SQL with `getData`, using real quoted names;
- reply in JSON only, following the message.

It has its own `AGENT_TRANSFORMER_MAX_TURNS` (default 10), parallel tool calls, and `outputSchema` support (today Inspector only).

### Export (decision 7)
- **Names** (decision 4): every exported view is named **`<table>_virtual`**, in the original table's schema (e.g. `employee.messy_virtual`, `employee.employee_skills_virtual`), so it never collides with an original table.
- **SQL** (`?format=sql`): one `.sql` file of `CREATE OR REPLACE VIEW "<schema>"."<table>_virtual"` statements in dependency order, with macros expanded and refs pointing at the exported `_virtual` views.
- **dbt** (`?format=dbt`): a `.tar.gz` made with `Bun.Archive` (checked: no dependency). It contains:
  - `dbt_project.yml`;
  - `models/sources.yml` (the original tables);
  - one model per virtual table, `models/<schema>/<schema>__<table>_virtual.sql`, configured with `schema` and `alias = '<table>_virtual'` so dbt builds the same names, with `{{ source() }}` kept and `{{ ref('<schema>__<table>_virtual') }}`;
  - `macros/<name>.sql` from `macros.yaml`;
  - `models/schema.yml` (columns, and `unique` and `not_null` tests for declared primary keys);
  - a README.

### Not changing
- **The data quality service:** it checks original tables only.
- **Quality dots:** in the Explorer they show in **Original** mode only (decision 5).
- **The warehouse service:** stays read-only and keeps its current safety model.

---

## 2. Interfaces

### Transform service (`:4005`, OpenAPI 3.1)

| Method | Path | Success | Errors |
|---|---|---|---|
| GET | `/transform/health` | `200 {status, database, usersService, warehouseService, dataQualityService, agentService}` | `503` naming what's down |
| POST | `/transform/fix` | Body `{warehouseConnectionId, schema, table, column?}`. Waits for the agent (`TF_TIMEOUT_MS`). `201` **ChangeSet** (`status: "draft"`). | `400`; `404` unknown connection, table, or column; `409 draft_pending`, `fix_in_progress`, `agent_not_configured`; `422 no_issues` (no active data quality issues), `warehouse_not_supported`; `502` upstream or `transform_invalid` (still failing after the fix attempts); `504 fix_timeout` |
| GET | `/transform/changes/{warehouseConnectionId}` | `200 {draft: ChangeSet \| null, applied: ChangeSet[]}`, newest first. Metadata only, no SQL. | `400`, `404` |
| POST | `/transform/changes/{warehouseConnectionId}/approve` | `200` the applied ChangeSet | `409 no_draft` |
| POST | `/transform/changes/{warehouseConnectionId}/rollback` | `200 {rolledBack: ChangeSet}`: the discarded draft, or else the latest applied change set | `409 nothing_to_roll_back` |
| DELETE | `/transform/changes/{warehouseConnectionId}` | `204` reset: every change set marked `disabled` (kept as history) | — |
| GET | `/transform/virtual/{warehouseConnectionId}` | `200 {tables: VirtualTable[]}`: the current virtual tables, applied plus the draft (`?draft=false` leaves the draft out), with **compiled SQL and columns**. Used by the warehouse service. | `400` |
| GET | `/transform/export/{warehouseConnectionId}?format=sql\|dbt` | `200` file download (`Content-Disposition`); applied tables only | `409 nothing_to_export` |
| GET | `/transform/macros` | `200 {macros: [{name, parameters, description}]}` | — |

**ChangeSet:** `{changeSetId, warehouseConnectionId, target: {schema, table, column?}, issueIds, summary, status, tables: [{schema, name, mode, version, columns: [{name, type}], primaryKey}], createdAt, appliedAt, rolledBackAt}`. No SQL.

**VirtualTable:** `{schema, name: "<table>_virtual", virtualOf: "<table>" | null, mode, origin: "draft" | "applied", changeSetId, version, compiledSql, columns: [{name, type}], primaryKey}`. ChangeSet tables also report the `_virtual` name.

### Warehouse service changes

| Method | Path | Change |
|---|---|---|
| GET | `/warehouse/description/{id}` | New `?view=original\|virtual` (default `original`). In `virtual`, each `replace` table's original is swapped for `<table>_virtual` with the virtual columns, and `new` tables are added as `<name>_virtual` (creating their schema when needed). Each table gains an `origin` (`original`, `virtual`, or `draft`) and, for virtual tables, `virtualOf` (the original table's name, or `null` for new tables). |
| POST | `/warehouse/data` | New body field `view` (default `original`). In `virtual`, a `<table>_virtual` name runs `SELECT * FROM (<compiledSql>) AS q LIMIT $1` in the existing read-only transaction. Untouched tables read as usual. A `replace` table's original name gives `404` in Virtual mode, because it has been swapped out. |
| POST | `/warehouse/virtual/check` | Body `{warehouseConnectionId, queries: [{name, sql}], trialRows}`. Returns `200 {results: [{name, ok, columns?: [{name, type}], error?}]}`. Internal: used by the transform service. |

`GET /warehouse/health` is unchanged and doesn't depend on the transform service.

### Agent service changes
- `PERSONAS` gains `transformer`. `outputSchema` is accepted for `inspector` **and** `transformer`.
- `createTransformer`: instructions in `src/agent/transformer.ts`, `parallelToolCalls: true`, and `AGENT_TRANSFORMER_MAX_TURNS` (default 10).

### `data-wizard` tables (`10-data-wizard-schema.sql`)

Two tables, appended to `scripts/dev/databases/sql/10-data-wizard-schema.sql`, written by the transform service only. Base table names are stored (`messy`); the `_virtual` postfix is added when they are served.

```sql
-- Transforms: one row per fix (a change set). A change set holds one or more
-- virtual table versions. Status: draft -> applied -> rolled_back, or
-- draft -> discarded. Reset marks every change set of a connection disabled
-- (kept as history, ignored everywhere). Written only by the transform service.
CREATE TABLE transform_change_set (
  uuid           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users (uuid) ON DELETE CASCADE,
  connection_id  uuid NOT NULL REFERENCES warehouse_connections (uuid) ON DELETE CASCADE,
  -- What the user asked to fix (the column is null for a table fix).
  target_schema  text NOT NULL,
  target_table   text NOT NULL,
  target_column  text,
  -- Catalog ids of the data quality issues the fix addresses.
  issue_ids      text[] NOT NULL DEFAULT '{}',
  -- Plain-language description shown to the user (never SQL).
  summary        text NOT NULL,
  status         text NOT NULL DEFAULT 'draft'
    CONSTRAINT transform_change_set_status_check
    CHECK (status IN ('draft', 'applied', 'rolled_back', 'discarded')),
  disabled       boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  applied_at     timestamptz,
  rolled_back_at timestamptz,
  disabled_at    timestamptz,
  -- Timestamps match the status: applied_at once applied (kept after a
  -- rollback), rolled_back_at only when rolled back, disabled_at only when disabled.
  CONSTRAINT transform_change_set_applied_check
    CHECK ((applied_at IS NOT NULL) = (status IN ('applied', 'rolled_back'))),
  CONSTRAINT transform_change_set_rolled_back_check
    CHECK ((rolled_back_at IS NOT NULL) = (status = 'rolled_back')),
  CONSTRAINT transform_change_set_disabled_check
    CHECK ((disabled_at IS NOT NULL) = disabled)
);
-- At most one live draft per connection.
CREATE UNIQUE INDEX transform_change_set_one_draft_idx
  ON transform_change_set (connection_id) WHERE status = 'draft' AND NOT disabled;
-- Rollback and listing: the newest applied change sets of a connection.
CREATE INDEX transform_change_set_applied_idx
  ON transform_change_set (connection_id, status, applied_at DESC) WHERE NOT disabled;

-- Transforms: one row per virtual table in a change set. sql_template is the
-- agent's SELECT with {{ source() }}, {{ ref() }} and macro placeholders;
-- compiled_sql is the self-contained SELECT the warehouse service runs.
-- version counts up per (connection, schema, table) across all change sets.
CREATE TABLE virtual_table_version (
  uuid          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  change_set_id uuid NOT NULL REFERENCES transform_change_set (uuid) ON DELETE CASCADE,
  connection_id uuid NOT NULL REFERENCES warehouse_connections (uuid) ON DELETE CASCADE,
  schema_name   text NOT NULL,
  -- Base name, without the _virtual postfix.
  table_name    text NOT NULL,
  -- replace: swaps out the original table of the same name; new: an added table.
  mode          text NOT NULL
    CONSTRAINT virtual_table_version_mode_check CHECK (mode IN ('replace', 'new')),
  version       integer NOT NULL
    CONSTRAINT virtual_table_version_version_check CHECK (version > 0),
  sql_template  text NOT NULL,
  compiled_sql  text NOT NULL,
  -- [{"name": "status", "type": "text"}, ...] from the warehouse check.
  columns       jsonb NOT NULL
    CONSTRAINT virtual_table_version_columns_check CHECK (jsonb_typeof(columns) = 'array'),
  -- Declared (not enforced) primary key: ["employee_id"].
  primary_key   jsonb NOT NULL DEFAULT '[]'
    CONSTRAINT virtual_table_version_primary_key_check CHECK (jsonb_typeof(primary_key) = 'array'),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT virtual_table_version_table_key UNIQUE (change_set_id, schema_name, table_name),
  CONSTRAINT virtual_table_version_version_key UNIQUE (connection_id, schema_name, table_name, version)
);
CREATE INDEX virtual_table_version_lookup_idx
  ON virtual_table_version (connection_id, schema_name, table_name, version DESC);
```

**How the service reads it** (in `storage/postgres-transform-repository.ts`):

```sql
-- The current virtual tables of a connection: per table, the draft if there is
-- one (when drafts are included), otherwise the newest applied version.
SELECT DISTINCT ON (v.schema_name, v.table_name) v.*, c.status AS change_set_status
FROM virtual_table_version v
JOIN transform_change_set c ON c.uuid = v.change_set_id
WHERE v.connection_id = $1
  AND NOT c.disabled
  AND (c.status = 'applied' OR (c.status = 'draft' AND $2))  -- $2: include the draft
ORDER BY v.schema_name, v.table_name, (c.status = 'draft') DESC, v.version DESC;

-- Rollback with no draft: the most recently applied change set.
SELECT uuid FROM transform_change_set
WHERE connection_id = $1 AND status = 'applied' AND NOT disabled
ORDER BY applied_at DESC
LIMIT 1;
```

- **Rollback without deletes:** a rolled-back change set's versions simply drop out of that query, so each table falls back to its previous applied version, or to the original table.
- **Version numbers:** a new version is `max(version) + 1` for the table across all rows, including discarded, rolled-back, and disabled ones. Numbers are never reused, and the version unique key holds.
- **Reset** is a single `UPDATE … SET disabled = true, disabled_at = now() WHERE connection_id = $1 AND NOT disabled`.
- **Saving a draft** writes the change set and all its versions in **one transaction**. The partial unique index turns a racing second draft into `409 draft_pending`.

### Environment (transform `.env.example`)
- **Service:** `TRANSFORM_HOST=127.0.0.1`, `TRANSFORM_PORT=4005`, `CORS_ORIGIN`.
- **Upstream services:** `USERS_SERVICE_URL`, `WAREHOUSE_SERVICE_URL`, `DATA_QUALITY_SERVICE_URL`, `AGENT_SERVICE_URL`, `UPSTREAM_TIMEOUT_MS=5000`.
- **Fixes:** `TF_TIMEOUT_MS=180000`, `TF_FIX_ATTEMPTS=2`, `TF_SAMPLE_ROWS=20`, `TF_SAMPLE_VALUE_CHARS=60`, `TF_CHECK_ROWS=100`, `TF_MAX_SQL_CHARS=20000`.
- **Database:** `DB_*`.

The warehouse service gains `TRANSFORM_SERVICE_URL`. The app gains `PUBLIC_TRANSFORM_SERVICE_URL`.

---

## 3. Layout (Service File Organization rule)

```text
data-wizard/services/transform/
  src/
    server.ts  app.ts  config.ts  http.ts  validation.ts  types.ts
    handlers/        health, fix, changes, virtual, export, macros
    clients/         upstream, users-client, warehouse-client, data-quality-client, agent-client
    storage/         transform-repository.ts (interface), postgres-transform-repository.ts
    compile/         template.ts (placeholder parser), macros.ts (expansion), compiler.ts (refs → WITH chain, cycles)
    changes/         fixer.ts (one fix: lookups, agent, compile, check, save, timeout), conversation.ts, state.ts (virtual state from change sets; approve and rollback rules)
    export/          sql-export.ts, dbt-export.ts
    prompts/         README.md, fix.md, sample.md, repair.md, example-reply.json, macros.yaml, templates.ts, build-prompt.ts, macro-catalog.ts, output-schema.ts, settings.ts
  scripts/preview-prompt.ts   bun run prompt:preview
  tests/unit/      mirrors src (handlers/, compile/, changes/, export/, prompts/)
  tests/integration/  postgres-transform-repository, server (fake agent, real DB)
  tests/helpers/   fakes (users, warehouse, data quality), fake-agent, in-memory repository, http-helpers, setup-env
  .env.example  openapi.yaml  README.md  SPEC.md  package.json  tsconfig.json  eslint.config.js  bunfig.toml  .gitignore
```

The agent client, fake agent, upstream helpers, prompt templates, and preview script follow the data quality service's versions. They are copied, not shared, because each service is deployed on its own.

---

## 4. Change implementation checklist

Work test-first. Each phase starts with its tests (see §7). Phases run in order, and each ends green.

**Phase 0: spikes (record the findings in §9)**
- [x] Confirm the one-row probe returns column names (including for empty results and duplicate names) and that `PREPARE` plus savepoints work for several queries in one read-only transaction.
- [ ] Confirm the OpenRouter structured output accepts the transformer schema, with nested arrays (needs a real key; manual).

**Phase 1: database**
- [x] The two tables, the partial unique index, and the lookup indexes in `10-data-wizard-schema.sql`, with tests in `scripts/dev/databases/tests/`. Apply them to the running DB with a script, as before.

**Phase 2: warehouse service**
- [x] `src/clients/transform-client.ts`: `getVirtual(connectionId, {draft})`.
- [x] Gateway: `checkQueries(address, queries, trialRows)` and `sampleQuery(address, sql, limit)`, read-only, with savepoints.
- [x] Handlers: the `view` option on description and data, with the overlay logic in `src/virtual/overlay.ts`, and `POST /warehouse/virtual/check`.
- [x] Config `TRANSFORM_SERVICE_URL`; `openapi.yaml`; README (Safety model: virtual SQL runs in the same read-only wrapper).

**Phase 3: agent service**
- [x] The `transformer` persona, `outputSchema` for it, `AGENT_TRANSFORMER_MAX_TURNS`, OpenAPI, and README.

**Phase 4: transform service**
- [x] Scaffold: package files, config, http, validation, health, OpenAPI with the "NOT A SECURE SERVICE" notice, README.
- [x] `compile/`, then `prompts/` (`macros.yaml` with about 8 macros: `normalize_whitespace`, `normalize_email`, `normalize_phone`, `parse_date_iso`, `money_2dp`, `text_to_boolean`, `safe_numeric`, `split_list`), then `storage/`, then `changes/`, then `export/`, then the handlers.
- [x] `scripts/preview-prompt.ts` and `bun run prompt:preview`.
- [x] Dev scripts: `scripts/dev/services/transform/{setup.sh, run.sh, README.md}`. **Register them in `setup.sh` (`STEPS`, after data-quality) and `start.sh` (`SERVICES`, after data-quality), and add the port to `stop.sh` (`PORTS`).**

**Phase 5: app**
- [x] `src/services/transform/`: types, errors, HTTP and mock clients, README, and tests. Config `PUBLIC_TRANSFORM_SERVICE_URL`; `ServicesContext`; test helpers.
- [x] Warehouse client: the `view` parameter on `description` and `sample` (and in the mock).
- [x] `src/state/TransformContext.tsx`: changes per connection (the draft and the applied sets), the running fix, and fix, approve, rollback, reset, and export actions. After each change, the description and sample reload.
- [x] Explorer:
  - an **Original / Virtual** `Segmented` master toggle that drives the tree and the sample;
  - **Fix** in the right-click menus (enabled when there are active issues and no draft), with a spinner while it runs, then a switch to **Virtual** to show the draft;
  - **Approve** and **Rollback** buttons on the draft's tables;
  - **Rollback** on the tables of the latest applied change set;
  - the draft's summary shown in a banner;
  - **Reset** (with a `Popconfirm`) and **Export** (a `Dropdown`: SQL or dbt) in the toolbar;
  - quality dots hidden in Virtual mode;
  - **Virtual styling:** in Virtual mode the tree and sample panels use a tinted background and border (antd theme tokens such as `colorPrimaryBg` and `colorPrimaryBorder`, so it works in dark mode), with a "Virtual warehouse" tag next to the toggle;
  - no SQL anywhere.
- [x] Status page: a transform service line (Database, Users, Warehouse, Data quality, and Agent dependencies).

**Docs**
- [x] Transform README:
  - the not-secure notice;
  - the model (change sets, drafts, rollback);
  - templates and macros;
  - compiling and the check;
  - the export formats;
  - code layout;
  - tests;
  - configuration.
- [x] `src/prompts/README.md`.
- [x] Also updated:
  - the warehouse, agent, app, and services READMEs;
  - `scripts/dev/README.md`;
  - `DEPENDENCIES.md` (no new packages: `Bun.Archive`, `Bun.YAML`, and `Bun.sql`);
  - the databases README;
  - this plan's status;
  - the prompt history.

---

## 5. High level test change description

- **Transform unit tests** (no DB, no model):
  - the template parser and macro expansion;
  - the compiler (refs → `WITH` chain, dependency order, cycles, unknown sources and refs, quoting, size limit);
  - the virtual state rules (overlay, edit in place, approve, the rollback undo stack, reset);
  - the prompts (placeholders, `macros.yaml` validation, the example reply against the output schema);
  - the fixer against a **fake agent**, a fake warehouse (describe, sample, check), and a fake data quality service. This covers the fix loop on compile and check errors, the timeout and cancel, the draft and fix guards, and saving nothing on failure;
  - the export (the SQL view order and `_virtual` names; the dbt archive's file list and contents, read back with `Bun.Archive`);
  - the handlers (validation and status codes), config, and the OpenAPI match.
- **Transform integration tests:**
  - the Postgres repository (one draft per connection, the rollback order, versions, cascades);
  - the full HTTP path with the fake agent and the real DB.
- **Warehouse:**
  - unit tests for the overlay and the `view` option with a fake transform client, and the check handler;
  - **integration tests for the check and the virtual samples against `demo-warehouse`**: `PREPARE` types, the probe's column names, the trial-read errors, savepoints isolating a failing query, and writes rejected in the read-only transaction.
- **Agent:** persona tests for `transformer` (its instructions, turn limit, `outputSchema`, and parallel tool calls).
- **Databases:** tests for the new tables, constraints, and indexes.
- **App:**
  - the transform client (HTTP and mock), and the warehouse client's `view` parameter;
  - `TransformContext`;
  - Explorer tests: the toggle switching the tree and sample, Fix (enabled or disabled, spinner, auto-switch to Virtual), Approve and Rollback, Reset with confirmation, the Export menu, quality dots hidden in Virtual mode, and no SQL in the DOM;
  - the Status page line.

## 6. Test change edge case summary

- **The fix guard:** a fix while a draft exists gives `409 draft_pending`; two fixes at once on one connection give `409 fix_in_progress`.
- **No issues:** a table or column without active data quality issues gives `422 no_issues`. The data quality service being down gives `502`.
- **Bad placeholders:**
  - a template naming a table that isn't in the description, or a ref to an unknown virtual table: a compile error, sent to the agent to fix;
  - a ref cycle (`a → b → a`): a compile error;
  - a macro with the wrong number of arguments, or an unknown macro: a compile error;
  - an argument containing quotes or commas inside parentheses: parsed correctly.
- **Names needing quotes** (spaces, quotes, upper case, reserved words) are quoted by the compiler, never by the model.
- **A check that fails at `PREPARE`** (unknown column) or only in the trial read (a bad cast on row 37): the Postgres message goes into the repair prompt. After `TF_FIX_ATTEMPTS`, `502 transform_invalid` and nothing is saved.
- **A query that tries to write** (`DELETE` inside a template, a CTE with `INSERT`): rejected by the subquery wrapper and the read-only transaction. A test checks the row counts before and after.
- **Duplicate output column names:** rejected by the check.
- **Empty source table:** the probe still returns the column names, and the sample is empty.
- **Edit in place:** a second fix on a fixed table receives the current virtual SQL. The new version replaces it, and the version number goes up by one.
- **Rollback:**
  - rolling back the only applied change set brings the original table back;
  - rolling back a split removes the `new` tables;
  - rollback with nothing applied gives `409`;
  - rolling back a draft discards it and leaves the applied ones as they were.
- **Reset** with a draft and applied sets marks them all `disabled`. Virtual then equals Original, a new fix is allowed (the disabled draft no longer counts), and export gives `409`. The rows stay in the database.
- **Virtual reads while the transform service is down:** `view=virtual` gives `502`, and `original` still works.
- **The timeout** cancels the agent run, closes the session, and saves nothing.
- **Export with nothing applied:** `409`. A draft is never exported.
- **Names** (both behaviours accepted by the developer, 2026-11-30): the agent writes base names, and a virtual name that would collide with an original table (a new `foo` when `foo_virtual` already exists) is a compile error. In Virtual mode, **Fix** on `messy_virtual` targets `messy` (via `virtualOf`), since data quality issues belong to the original. A `new` table (`virtualOf: null`) has no Fix.
- **Export names:** every view is `<table>_virtual`, including a `replace` table (`messy_virtual`) and a `new` one, and refs point at the `_virtual` names.
- **The connection or user is deleted:** the change sets cascade.

## 7. Test change implementation checklist

- [x] Databases (test-first, in `scripts/dev/databases/tests/`, rolled back):
  - both tables and their columns exist;
  - the status, mode, version, and `jsonb` array CHECKs reject bad rows;
  - the timestamp-and-status CHECKs (e.g. `applied` without `applied_at`; `disabled` without `disabled_at`);
  - a second live draft for a connection is rejected, but allowed once the first is disabled;
  - the duplicate `(change_set, schema, table)` and `(connection, schema, table, version)` keys;
  - cascades from the user, the connection, and the change set;
  - the current-state query picks the draft over applied and the newest applied version, and ignores rolled-back and disabled change sets.
- [x] Warehouse: `tests/unit/virtual/overlay.test.ts`, `tests/unit/handlers/` (the `view` option, check), `tests/unit/clients/transform-client.test.ts`, `tests/integration/virtual-check.test.ts`.
- [x] Agent: `tests/unit/persona.test.ts` (transformer cases).
- [x] Transform:
  - `tests/unit/compile/` (template, macros, compiler), `tests/unit/changes/` (state, fixer), `tests/unit/export/`, `tests/unit/prompts/`, `tests/unit/handlers/`, config, OpenAPI;
  - `tests/integration/` (repository, server);
  - helpers: the fake agent (a copy of the data quality one), fake warehouse, fake data quality service, in-memory repository.
- [x] App: `src/services/transform/tests/`, warehouse client tests, `src/state/tests/TransformContext.test.tsx`, `src/views/explorer/tests/ExplorerTransform.test.tsx`, and the Status view test.
- [x] Docs: the test tables in each README.
- [x] Run every service's `check` and integration suite, and the app tests. The pre-commit hook covers the changed components.

---

## 8. Decisions (2026-11-30)

| # | Question | Answer | Effect on the plan |
|---|---|---|---|
| 1 | Agent persona | **A new `transformer` persona** | Phase 3 |
| 2 | Rollback semantics | **Roll back the most recent change** | With no draft, rollback undoes the latest applied change set (an undo stack) |
| 3 | One draft per connection | **Yes** | Partial unique index; `409 draft_pending` |
| 4 | Virtual names | **Every virtual view gets the postfix `_virtual`** (not `_clean`), **shown everywhere for now** (the frontend may hide it later) | `<schema>.<table>_virtual` in the virtual description, samples, change sets, and both exports. Stored as the base name, with the postfix added by the transform service. |
| 5 | Quality dots in Virtual mode | **Hidden** | — |
| 6 | After a fix | **Switch to Virtual automatically, and give Virtual mode a distinct style** | Tinted panels and a "Virtual warehouse" tag, from antd theme tokens |
| 7 | Toggle memory | *Not answered:* the proposed default is kept, for the browser session only (component state) | — |
| 8 | Reset | **Mark change sets disabled, with a boolean column** | `transform_change_set.disabled` (and `disabled_at`). Disabled sets are ignored everywhere. |

## 9. Implementation notes

**Phase 0 findings**
- **Column names:** the probe `SELECT x.* FROM (SELECT 1) AS one LEFT JOIN LATERAL (<q>) AS x ON true LIMIT $1` always returns one row, whose keys are the column names, even for an empty result.
- **Duplicate names:** they collapse to one key, so a mismatch between the count of `result_types` and the count of keys detects them.
- **Types and savepoints:** `PREPARE` and `pg_prepared_statements.result_types` work in a read-only transaction, and savepoints isolate a failing query.
- **Prepared statements belong to the session,** not the transaction, so each check uses a unique name and always deallocates.
- **Probe first:** it runs before `PREPARE`, so multi-statement text is refused by the bound, wrapped probe before it can reach `PREPARE`.
- **Structured output** with the transformer schema still needs a real OpenRouter key: manual.

**Deviations and additions**
- **The fix prompt** lives in the transform service (`src/prompts/`: `fix.md`, `current*.md`, `sample*.md`, `repair.md`, `example-reply.json`, `macros.yaml`), following the Service File Organization rule, with `bun run prompt:preview`. The agent's `transformer` persona holds only the system prompt.
- **Ten macros:** `empty_to_null`, `normalize_whitespace`, `title_case`, `normalize_email`, `normalize_phone`, `text_to_boolean`, `safe_numeric`, `money_2dp`, `parse_date_iso`, and `split_list`. Every one is run on real Postgres in `tests/integration/macros.test.ts`, and bad inputs become NULL rather than an error.
- **Serving compiles from the current templates** on every read, so a `ref()` always uses the current version of the table it names. `compiled_sql` is stored for the record. A fix also re-checks current virtual tables that `ref()` a changed table.
- **Reply validation** (`changes/validate-reply.ts`) checks that:
  - the target is returned as `replace`;
  - a `replace` table names an original table;
  - a `new` table isn't named like an original, and neither is its `_virtual` name;
  - primary key columns are in the output.
- **Warehouse service:**
  - virtual reads that Postgres rejects return `422 virtual_query_failed`;
  - the check endpoint takes 1–20 queries of up to 50,000 characters, with `trialRows` from 1 to 1000 (default 100);
  - the transform service gives warehouse calls at least a 60 s timeout, because a check runs every query.
- **Bun SQL parameters:** `jsonb` and array values are sent as JSON text and cast (`::text::jsonb`, `jsonb_array_elements_text`), because Bun re-encodes a string bound directly to `jsonb`.
- **Installing the transform service's dev dependencies** used a temporary Bun cache (`BUN_INSTALL_CACHE_DIR`), because the sandbox can't write `~/.bun`. `bun.lock` is committed as usual.
- **App:**
  - the Explorer reloads virtual descriptions per transform revision, from a deferred effect (the React rules forbid setting state synchronously inside an effect);
  - the selection follows the toggle through `virtualOf`;
  - Fix is enabled while the original's issues are still unknown (the service answers `422 no_issues`), and disabled once they are known to be none;
  - the mock warehouse serves the mock transform client's virtual tables.
- **Two database tests made independent of live data** (9c, 9d): they clear the user's evaluation markers inside their rollback.

**Results** (all typecheck- and lint-clean)

| Component | Unit | Integration |
|---|---|---|
| Databases | 41 of 43 pass | — |
| Users | 105 | 11 of 12 pass |
| Warehouse | 120 | 23 |
| Agent | 127 | 16 (1 skipped, the live-model test) |
| Data quality | 155 | 9 |
| Transform | 150 | 25 |
| App | 207 (and `bun run build` succeeds) | — |

- **The three failures were already failing before this work, and are unrelated:**
  - databases test 10 and users test 18 expect the default user's `devMode` to be `false`, but the live database has it `true`;
  - databases test 3 re-runs `setup.sh`, which needs Docker (blocked in the sandbox).
- **The new tables were applied to the running `data-wizard` database** with a one-off script. `./setup.sh` creates them on a fresh setup.

**Still to do (manual)**
- `./restart.sh`. The transform service starts after data quality, and it needs `bun install`; `./setup.sh`, or `scripts/dev/services/transform/setup.sh`, does that.
- With a real OpenRouter key, in the Explorer:
  1. Evaluate a table, then Fix it;
  2. check the draft in Virtual mode, then Approve, Rollback, and Export;
  3. read the `[transform] fix …` line in the service output.

  Confirm the model accepts structured output with tools; the repair loop is the fallback if it doesn't.
