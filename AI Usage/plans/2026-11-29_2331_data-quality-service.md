# Plan: Data Quality Service and Explorer Integration

- **Created:** 2026-11-29 23:31 PST · **Revised:** 2026-11-29 23:52 PST (SPEC update) · 2026-11-30 (developer decisions)
- **Status:** IMPLEMENTED (2026-11-30). Manual check with a real OpenRouter key is pending; see §7.
- **Source:** `data-wizard/services/dataQuality/SPEC.md` (service and app integration, per its workflow), checked against `data-wizard/app/SPEC.md` (Warehouse Explorer data-quality items) and root `SPEC.md` (Data Quality Service phase).
- **Builds on:** `2026-11-29_1858_warehouse-service.md` and `2026-11-29_2147_agent-service.md` (both IMPLEMENTED).

> **Not a secure service.** Data Wizard is a proof of concept. This service, like the others, has **no authentication or authorization**: any local caller can start checks (spending the connection owner's model credits), read every result, and write to `data-wizard`. It must only run on a developer machine, bound to `127.0.0.1`. The service README and OpenAPI description say so.

### Revision 1: the SPEC update (2026-11-29 23:52)
- Requests wait for the result, through the existing agent session and chat API, with fix-up re-prompts.
- Results are stored in `data-wizard`.
- Checks start from a right-click **Evaluate** menu, with spinners and a client cache.
- Colours are green, yellow, and red.
- The deterministic profiling step is dropped.

### Revision 2: the developer's decisions (2026-11-30)
| # | Question | Answer | Effect on the plan |
|---|---|---|---|
| 1 | HTTP method | **POST** | `POST /data-quality/evaluate/table` and `…/column` |
| 2 | Red threshold | **5 or more** | Green = 0, yellow = above 0 and below 5, red = 5 or more. The capped `status` alone drives colour (`totalWeight` is dropped). |
| 3 | Inspector persona | **Yes** | An optional `persona: "inspector"` on agent sessions |
| 4 | Storage owner | **The data quality service writes to `data-wizard` directly with `Bun.sql` and serves all quality data** | No users service changes. The read endpoint lives in this service. |
| 5 | Table additions (`issue_id`, `attributes`, timestamps, `column_quality_evaluation`) | **Approved** | — |
| 6 | Old results on a re-check | **Mark them "stale"** | A re-check marks the column's previous **active** issues `stale` and inserts the new ones as `active` (decision 7) |
| — | Timeout | **120 s** | `DQ_TIMEOUT_MS=120000` |
| — | Security | **Not a concern (POC); document it** | The notice above, plus the README, OpenAPI, and root docs |

---

## 1. High-Level Change Description

This plan adds a **data quality service** (`data-wizard/services/dataQuality/`, port **4004**). It asks the agent to check a table or a column against the SPEC's checklist, scores the issues it finds using a fixed catalog of known issues, **stores them in `data-wizard`** with `Bun.sql`, and **serves all quality data** to the app. The Explorer starts checks from a right-click menu, shows spinners while they run, and colours columns from the stored issues.

```mermaid
sequenceDiagram
  participant App as Explorer
  participant DQ as data quality service :4004
  participant W as warehouse service :4002
  participant A as agent service :4003
  participant DB as data-wizard (Postgres)
  App->>DQ: POST /data-quality/evaluate/column {warehouseConnectionId, schema, table, column}
  DQ->>W: GET /warehouse/description/{id} (table and column exist; column list)
  DQ->>A: POST /agent/session {warehouseConnectionId, persona: "inspector"}
  DQ->>A: WebSocket: message = checklist + catalog ids + JSON format
  A->>A: Inspector uses getTableSchema / getData
  A-->>DQ: text-delta… done (JSON)
  alt malformed JSON (up to 2 times)
    DQ->>A: message: "Fix your reply: <validation errors>"
  end
  DQ->>A: DELETE /agent/session/{id}
  DQ->>DQ: map issue ids to catalog weights, names, descriptions; status = min(5, sum)
  DQ->>DB: one transaction: earlier active issues → stale; insert new; record evaluation
  DQ-->>App: 200 {columns: [{column, status, issues}]}
  App->>App: update the quality cache; colour the column
  Note over App,DQ: On opening a table: GET /data-quality/results/{connectionId}?schema=&table=
```

### API

| Method & path | Body / query | Response |
|---|---|---|
| `POST /data-quality/evaluate/table` | `{warehouseConnectionId, schema, table}` | `200 EvaluationResult` for every column |
| `POST /data-quality/evaluate/column` | `{warehouseConnectionId, schema, table, column}` | `200 EvaluationResult` for that column |
| `GET /data-quality/results/{warehouseConnectionId}` | `?schema=&table=` (optional; `table` needs `schema`); `?includeStale=true` (optional) | `200 {columns: StoredColumnQuality[]}`: each evaluated column's last check time, status, and issues |
| `GET /data-quality/health` | — | `{status, database, usersService, warehouseService, agentService}` |

```ts
EvaluationResult = { warehouseConnectionId, schema, table, evaluatedAt, columns: ColumnResult[] }
ColumnResult = {
  column,
  status: number,         // min(5, sum of active issue weights), one decimal
  issues: Issue[]
}
StoredColumnQuality = ColumnResult & { schema, table, evaluatedAt }
Issue = {
  id,                      // row uuid
  issueId, name, description, weight,
  attributes: Record<string, unknown>,
  status: "active" | "hidden" | "resolved" | "stale",
  createdAt, updatedAt
}
```

- **What counts toward `status` and colour:** only `active` issues.
- **What `results` returns:** `active`, `hidden`, and `resolved` issues by default; `stale` ones only with `includeStale=true` (history).
- **Errors:**
  - `400` validation;
  - `404` unknown connection, table, or column;
  - `409 agent_not_configured`, when the connection's owner has no saved key;
  - `409 evaluation_in_progress`, for a duplicate check;
  - `422 warehouse_not_supported`;
  - `422 too_many_columns`;
  - `502 agent_output_invalid`, still malformed after the fix attempts;
  - `502` for an upstream that's down;
  - `504 evaluation_timeout`, after 120 s.

### Database (`scripts/dev/databases/sql/10-data-wizard-schema.sql`)

```sql
-- One row per issue found (SPEC "column-data-quality", plus the approved additions).
CREATE TABLE column_data_quality (
  uuid                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid NOT NULL REFERENCES users (uuid) ON DELETE CASCADE,
  connection_id       uuid NOT NULL REFERENCES warehouse_connections (uuid) ON DELETE CASCADE,
  schema_name         text NOT NULL,
  table_name          text NOT NULL,
  column_name         text NOT NULL,
  issue_id            text NOT NULL,              -- catalog id
  problem_name        text NOT NULL,
  problem_description text NOT NULL,
  issue_weight        numeric(3,1) NOT NULL CHECK (issue_weight >= 0 AND issue_weight <= 5),
  attributes          jsonb NOT NULL DEFAULT '{}',
  status              text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'hidden', 'resolved', 'stale')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX column_data_quality_lookup_idx
  ON column_data_quality (connection_id, schema_name, table_name, column_name, status);

-- One row per evaluated column: tells "checked, no issues" (green) from "never checked".
CREATE TABLE column_quality_evaluation (
  connection_id uuid NOT NULL REFERENCES warehouse_connections (uuid) ON DELETE CASCADE,
  schema_name   text NOT NULL,
  table_name    text NOT NULL,
  column_name   text NOT NULL,
  user_id       uuid NOT NULL REFERENCES users (uuid) ON DELETE CASCADE,
  evaluated_at  timestamptz NOT NULL,
  PRIMARY KEY (connection_id, schema_name, table_name, column_name)
);
```

`user_id` is the **connection's owner** (from the users service).

### Issue catalog (the SPEC's "pre-defined list of detectable issues")

The agent can only report issues **by catalog id**, with attributes. The service supplies the name, description, and weight.

| SPEC check | `issueId` | Weight | Attributes the agent is asked for |
|---|---|---|---|
| Status column: excessive cardinality | `status_high_cardinality` | 1.0 | `distinct`, `rows` |
| Status: several states meaning the same | `status_synonymous_values` | 1.5 | `groups` |
| Status: not industry standard / could be swapped | `status_nonstandard` | 0.5 | `suggested`, `mapping` |
| Email fails the standard regex | `email_invalid_format` | 1.5 | `invalidCount`, `invalidRate`, `examples` |
| Required field, missing or empty > 0.01% | `missing_values_minor` | 0.5 | `missingCount`, `missingRate` |
| ″ > 0.1% | `missing_values_moderate` | 1.0 | ″ |
| ″ > 1% | `missing_values_severe` | 2.0 | ″ |
| Should be split into several columns | `should_split` | 1.0 | `separator`, `suggestedColumns` |
| Date not in an international standard format | `date_nonstandard_format` | 1.0 | `observedFormat`, `suggested` |
| Date needs a time-zone offset | `date_missing_timezone` | 0.5 | `type` |
| Money not stored with 2 decimal places | `money_not_two_decimals` | 1.0 | `maxDecimals`, `examples` |
| No currency column | `money_missing_currency` | 0.5 | — |
| Boolean stored as a string | `boolean_as_text` | 1.0 | `values` |
| Phone not in an international format | `phone_nonstandard_format` | 1.0 | `examples`, `suggested: "E.164"` |
| Should be its own table (e.g. tags) | `should_be_own_table` | 1.5 | `separator`, `examples` |

The three missing-value tiers are exclusive: only the highest one reported is kept.

### Key design decisions (resolved)

1. **`POST`** for both evaluate endpoints, with the SPEC's paths.
2. **Requests wait for the result**, with `DQ_TIMEOUT_MS=120000`. A table check is **one agent session and one prompt covering every column**, and the agent is told to batch its SQL. A wide table or slow model may still return `504`; the user can check columns one at a time.
3. **Inspector persona** (agent service change). `POST /agent/session` gains an optional `persona: "gandolf" | "inspector"` (default `gandolf`; an unknown value is `400`). The inspector has neutral, JSON-only instructions, the same MCP tools, and its own turn limit (`AGENT_INSPECTOR_MAX_TURNS`, default 20).
4. **Talking to the agent.** The service:
   - creates a session;
   - opens the chat WebSocket (Bun's built-in client) and sends the prompt: checklist, catalog ids, and the exact JSON format, with an example;
   - collects the `text-delta` frames until `done`, then pulls out the JSON (a fenced block, or the outermost `{…}`) and validates it by hand;
   - when the reply is malformed, sends "Fix your reply" with the errors, up to `DQ_FIX_ATTEMPTS=2` times;
   - always deletes the session, including after a timeout (it sends `cancel` first), an error, or a closed socket.

   An `error agent_not_configured` frame becomes `409`.
5. **This service owns the quality data.** It writes to and reads from `data-wizard` directly with `Bun.sql`, using its own `DB_*` settings, the same pattern as the users service. Each evaluation is saved in **one transaction**, so a failure saves nothing. The users service is called only to look up the connection (address and owner).
6. **Approved additions:** `issue_id`, `attributes`, timestamps, and `column_quality_evaluation`.
7. **Re-checking marks old results stale.** In one transaction:
   - the column's **active** issues become `stale` (`updated_at` set);
   - the new issues are inserted as `active`;
   - `column_quality_evaluation.evaluated_at` is set.

   `hidden` and `resolved` issues are left alone, and a newly found issue whose `issue_id` is already `hidden` or `resolved` for that column **isn't raised again**. A failed or timed-out check changes nothing. Changing an issue's status in the UI is out of scope.
8. **Status and colours.** `status` = min(5, sum of active weights). Colour: **0 → green**, **above 0 and below 5 → yellow**, **5 or more → red**. A column that was never checked has no colour.
9. **Explorer UI** (antd only):
   - **Right-click** a table in the tree → antd `Dropdown` (`trigger: ["contextMenu"]`) with **Evaluate** (every column). Right-click a column, in the Sample header or the Columns tab row → **Evaluate** (that column).
   - A **spinner** (`Spin size="small"`) shows next to the table name or column while its check runs.
   - **Colours:** a `Badge` dot plus a coloured left border on Sample headers, and a coloured `Tag` with the status in Columns rows. **Hover** (`Popover`) lists the active issues: name, description, weight, and attributes.
   - **Client cache:** a `QualityProvider` context, keyed by connection, schema, table, and column. It's loaded from `GET /data-quality/results/…` when a table opens and updated from each evaluation response. A check already running for the same column or table is not started again.
   - **Errors:** a toast; `agent_not_configured` links to the Open AI Key form.
10. **Limits:** `DQ_MAX_COLUMNS=40` per table check; one running check per column or table (a duplicate gets `409`).
11. **No new dependencies.**
12. **Security:** none, by design (POC). This is stated in the service README, the OpenAPI `info.description`, `data-wizard/services/README.md`, and `scripts/dev/README.md`. Your root README's "Known issues" list is yours to update.

### Out of scope
- Changing issue status (hide or resolve) in the UI; fixes turned into transforms (the Trino phase).
- Scheduled or background checks; auth between services.
- Deterministic profiling (it can be added later without changing the API).

### Environment (`.env.example`, data quality service)
```
DATA_QUALITY_HOST=127.0.0.1
DATA_QUALITY_PORT=4004
CORS_ORIGIN=http://localhost:3000
USERS_SERVICE_URL=http://127.0.0.1:4001
WAREHOUSE_SERVICE_URL=http://127.0.0.1:4002
AGENT_SERVICE_URL=http://127.0.0.1:4003
UPSTREAM_TIMEOUT_MS=5000
DQ_TIMEOUT_MS=120000
DQ_FIX_ATTEMPTS=2
DQ_MAX_COLUMNS=40
# data-wizard database (quality results)
DB_HOST=127.0.0.1
DB_PORT=5432
DB_USER=admin
DB_PASSWORD=password
DB_NAME=data-wizard
```

### File layout
```
data-wizard/services/dataQuality/
  SPEC.md (yours)  README.md  openapi.yaml  package.json  tsconfig.json  eslint.config.js
  bunfig.toml  .env.example  .gitignore
  src/
    server.ts  app.ts  config.ts  http.ts  types.ts  validation.ts  upstream.ts
    users-client.ts  warehouse-client.ts
    agent-client.ts       # session create/delete + WebSocket send/collect, timeout, cancel
    catalog.ts            # issue catalog
    prompt.ts             # evaluation and fix-up prompts
    parse-reply.ts        # extracts and validates the JSON reply
    scoring.ts            # findings → Issues and status (pure)
    quality-repository.ts # QualityRepository interface
    postgres-quality-repository.ts  # Bun.sql: save (stale + insert + evaluation, one transaction), read
    evaluator.ts          # one evaluation: checks, session, prompt, fix loop, score, save
    handlers/ health.ts  evaluate.ts  results.ts  types.ts
  tests/helpers/ setup-env.ts  fakes.ts  fake-agent.ts  in-memory-quality-repository.ts  http-helpers.ts  integration-helpers.ts
  tests/unit/…  tests/integration/…
data-wizard/services/agent/       (+ inspector persona; tests)
scripts/dev/databases/            (+ 2 tables; tests)
data-wizard/app/src/services/data-quality/   (client, mock, QualityProvider, README, tests)
data-wizard/app/src/views/explorer/          (context menus, spinners, colours, hover; tests)
scripts/dev/services/data-quality/  setup.sh  run.sh  README.md
```

---

## 2. Change Implementation Checklist

**Database (tests first)**
- [ ] `column_data_quality` and `column_quality_evaluation` in `10-data-wizard-schema.sql`, with database tests (columns, CHECKs, cascades, primary key); apply to the running database (or re-run the databases setup)
- [ ] Databases README and SPEC note (the SPEC is yours)

**Agent service (tests first)**
- [ ] `persona` option on `POST /agent/session`; `src/agent/inspector.ts` (instructions, turn limit); config `AGENT_INSPECTOR_MAX_TURNS`; OpenAPI, README

**Data quality service (tests first, one module at a time)**
- [ ] Scaffolding (copied from the agent and users services), `.env.example`, `openapi.yaml` (with the "not secure" notice)
- [ ] `config.ts`, `http.ts`, `validation.ts`, `upstream.ts`, `users-client.ts`, `warehouse-client.ts`
- [ ] `catalog.ts`, `scoring.ts`, `prompt.ts`, `parse-reply.ts`
- [ ] `quality-repository.ts`, `postgres-quality-repository.ts`
- [ ] `agent-client.ts`
- [ ] `evaluator.ts`, `handlers/`, `app.ts`, `server.ts` (graceful shutdown: cancel running checks, close the database pool)
- [ ] README (security notice, diagram, catalog, scoring, colours, stale rules, prompts, limits, API, env, tests)

**App (tests first)**
- [ ] `PUBLIC_DATA_QUALITY_SERVICE_URL`; wire `dataQualityClient` through config, `ServicesContext`, `AppProviders`, `main.tsx`, and `tests/helpers/helpers.tsx`
- [ ] `services/data-quality/` (types, HTTP client, mock, index, README) and `QualityProvider`
- [ ] Status page line ("Data quality service": Database, Users service, Warehouse service, Agent service)
- [ ] Explorer: tree context menu, column context menus, spinners, colours, `Popover`, toasts
- [ ] READMEs: views, health, app, `tests/README.md`

**Dev scripts and root files**
- [ ] `scripts/dev/services/data-quality/setup.sh`, `run.sh`, `README.md`
- [ ] Register in `setup.sh` (`STEPS`), `start.sh` (`SERVICES`, after the agent), and `stop.sh` (`PORTS`)
- [ ] `scripts/dev/README.md` and `data-wizard/services/README.md` (with the security note), `DEPENDENCIES.md` (no new packages)

**Wrap-up**
- [ ] Run every suite; manual check with a real key: right-click `employee.messy_employee_dataset` → Evaluate, then right-click `remote_work` → Evaluate and confirm earlier issues are `stale`
- [ ] Mark the plan IMPLEMENTED; list SPEC lines for you (POST, the results endpoint, the added columns, the table, and `stale`)

---

## 3. High-Level Test Change Description

| Suite | Where | Needs | Covers |
|---|---|---|---|
| Databases | `scripts/dev/databases/tests/` | Docker / Postgres | The new tables, CHECKs (including `stale`), cascades, primary key |
| Agent | `services/agent/tests/unit/` | Nothing | The `persona` option, inspector instructions and turn limit (ScriptedModel) |
| DQ unit | `services/dataQuality/tests/unit/` | Nothing | Catalog, scoring, prompt, parsing, the fix loop, timeout and cancel, session clean-up, the evaluator with an **in-memory repository**, handlers, errors, OpenAPI. Uses a **fake agent service** (HTTP + WebSocket on a random port, scripted replies). |
| DQ integration | `services/dataQuality/tests/integration/` | Postgres | The Postgres repository on `data-wizard` (stale rules, transactions, reads, cascades) and the full HTTP path with the fake agent |
| App | `src/services/data-quality/tests/`, `src/views/explorer/tests/`, `src/views/status/tests/` | Nothing (mocks) | Client, cache, context menus, spinners, colours, hover, errors |

### Test cases

**Catalog and scoring (pure)**
1. Each catalog id is unique, with a name, a description, and a weight between 0 and 5.
2. `status` = min(5, sum of active weights), rounded to one decimal (e.g. 6.5 becomes 5).
3. Colour bands: 0 green; 0.5 and 4.9 yellow; 5.0 red.
4. Missing-value tiers are exclusive (only the highest is kept).
5. Unknown issue ids in a reply are dropped (and logged); weights and names always come from the catalog.

**Prompt and reply parsing**
6. The prompt lists every SPEC check, every catalog id, the columns being checked, and the exact JSON format.
7. Parsing accepts plain JSON, a fenced block, and JSON with text around it; it rejects a missing `columns` array, a non-string `issueId`, a column that wasn't requested, and invalid JSON, each with a readable error.

**Agent conversation (fake agent service)**
8. A valid first reply needs one message; the session is created with `persona: "inspector"` and deleted afterwards.
9. A malformed first reply gets "Fix your reply" with the errors; a valid second reply succeeds.
10. Still malformed after `DQ_FIX_ATTEMPTS` gives `502 agent_output_invalid`; the session is deleted and nothing is saved.
11. No reply within `DQ_TIMEOUT_MS` (200 ms in the test) gives `504 evaluation_timeout`; `cancel` is sent, the session deleted, and nothing saved.
12. An `error agent_not_configured` frame gives `409`; `invalid_api_key` gives `502` with the agent's message.

**Endpoints (unit, in-memory repository)**
13. `evaluate/column` returns one `ColumnResult` and saves it; `results` then returns it with `evaluatedAt`.
14. `evaluate/table` returns and saves every column, including columns with no issues (status 0, green).
15. Validation `400`; unknown connection, table, or column `404`; non-Postgres `422`; more than `DQ_MAX_COLUMNS` columns `422`; a duplicate running check `409`.
16. `results` filters by schema and table (`table` without `schema` is `400`), leaves out `stale` unless `includeStale=true`, and returns an empty list for a never-checked table.
17. Health reports `ok` or `unavailable` per dependency, including the database.
18. Every route is documented in `openapi.yaml` and the other way round; the OpenAPI description includes the "not secure" notice.

**Repository (integration, `data-wizard`)**
19. A re-check marks the column's previous **active** issues `stale` (with `updated_at` set) and inserts the new ones `active`; other columns are untouched.
20. `hidden` and `resolved` issues are untouched by a re-check, and the same `issue_id` isn't inserted again as `active`.
21. The evaluation marker is written even with no issues; `user_id` is the connection's owner.
22. A failure part-way through a save rolls back (no stale marking, no partial inserts).
23. Deleting the connection or the user deletes its quality rows (cascade); mixed-case schema, table, and column names round-trip.

**Agent persona**
24. `persona: "inspector"` uses the inspector instructions and turn limit; leaving it out keeps Gandolf; an unknown persona gives `400`.

**App**
25. Opening a table loads stored results into the cache and colours its columns (green, yellow, red at 5 or more), with no check started.
26. Right-clicking a table node shows **Evaluate**; clicking it shows spinners on the table and every column, then colours them from the response.
27. Right-clicking a Sample header or a Columns row shows **Evaluate** for that column; only that column spins and updates.
28. Hovering a coloured column shows its active issues (name, description, weight, attributes).
29. Evaluate while the same check runs does nothing; an error shows a toast, and `agent_not_configured` links to the Open AI Key form.
30. A response for a table the user has left updates the cache without disturbing the open table.
31. The client calls the right paths; the Status page shows the data quality line with its four dependencies.

## 4. Test Edge Case Summary
- **Replies:** JSON with text around it, fenced or not; extra fields; unknown ids; columns that weren't asked for; empty `issues`.
- **Timing:** a timeout during the fix loop; the agent dropping the socket; the session already gone at clean-up; shutdown during a check.
- **Storage:** re-checks with hidden or resolved issues; stale history kept; columns with no issues; rollback; cascades; mixed-case names.
- **Colours:** exactly 0, exactly 5, and above 5 (capped); never-checked columns.
- **UI:** a double Evaluate; switching tables while a check runs; a service down; no key saved.

## 5. Test Implementation Checklist
- [ ] DQ helpers:
  - `fake-agent.ts`: an HTTP + WebSocket fake agent service with scripted replies, delays, and error frames; records sessions created and deleted;
  - `in-memory-quality-repository.ts`;
  - `fakes.ts`: users and warehouse clients;
  - `http-helpers.ts`, `integration-helpers.ts`, `setup-env.ts`.
- [ ] DQ: cases 1–18 (unit), 19–23 (integration)
- [ ] Databases: the new tables; agent: case 24
- [ ] App: cases 25–31; a mock data quality client with controllable delays and results
- [ ] Test sections in every README touched

---

## 6. Spec Review

| SPEC item | Plan | Note |
|---|---|---|
| `evaluate/table` and `evaluate/column` with a JSON payload | ✅ | `POST` (Revision 2, #1); please change "get" to "post" in the SPEC |
| Results per column; 0–5 status; weights sum to a max of 5 | ✅ | `status` = min(5, sum) |
| Issues from a predefined list: name, description, attributes, weight | ✅ | The catalog; the agent reports ids and attributes only |
| The checklist | ✅ | In the prompt; every check mapped to a catalog id |
| Start agent session → prompt with expected format → wait → fix malformed → return or time out | ✅ | **120 s** timeout (the SPEC says 60 s; please update) |
| Right-click → Evaluate; spinners; client cache updated | ✅ | Decision 9 |
| `column-data-quality` table and its fields; status values | ✅ + additions | `issue_id`, `attributes`, timestamps, `stale`, `column_quality_evaluation` (approved) |
| "Update the users service with a new endpoint to get column-data-quality data" | ⚠️ Changed by decision | The **data quality service** serves it (`GET /data-quality/results/…`), per Revision 2, #4; please update the SPEC |
| Green = 0, red, yellow in between | ✅ | Red = **5 or more** (Revision 2, #2); please update the SPEC's "above 5" |
| Data source: Postgres via `Bun.sql` | ✅ | This service, directly |
| Workflow: plan (service + app) → OpenAPI → tests → service → app stub → app tests → app → Explorer view | ✅ | §2 follows this order |
| App SPEC: hover for detailed results | ✅ | `Popover` |
| POC security | ✅ | Documented as not secure (decision 12) |

---

## 7. Implementation Notes (2026-11-30)

**Results** (lint and typecheck clean everywhere):

| Suite | Unit | Integration |
|---|---|---|
| Data quality service | 68 pass | 7 pass |
| Agent service | 109 pass | 16 pass, 1 skipped (live model) |
| App | 184 pass | — |
| Databases (`data-wizard` schema and data quality tables) | 12 pass | — |
| Users | 105 pass | 11 pass, 1 fail* |
| Warehouse | 88 pass | 16 pass |

\* The users integration failure is unrelated: an existing seed-data case expects Loren's `devMode` to be false, but it's `true` in the live database. A database reset fixes it.

**Changes from the plan:**
- **Database:** the sandbox can't run Docker, so the two tables were added to the running `data-wizard` database with the same `CREATE TABLE` statements (additive; nothing reset). A fresh `scripts/dev/databases/setup.sh` builds them from `10-data-wizard-schema.sql`.
- **Database tests:** two existing agent-settings tests assumed Loren had no saved settings. They now clear them inside their rolled-back transaction, so they pass after a key has been saved.
- **Missing key:** the "no saved key" toast tells the user where to set a key (user settings → Open AI Key) instead of linking to the form. Opening the form from the Explorer would need the layout's modal state plumbed through.
- **Column marker:** checked columns get a coloured `Badge` dot. The extra coloured left border on Sample headers was dropped: the dot plus the Columns-tab tag were enough.
- **Mock data:** the mock data quality client marks `movie.movies.genres` yellow and `movie.ratings.rating` red, so mock mode shows every colour.
- **Long requests:** `Bun.serve`'s idle timeout is raised (to 135 s) so evaluate requests can wait the full 120 s.

**Pending (developer):**
- [ ] Run `./stop.sh`, then `./start.sh` (the data quality service is new; the agent service needs the persona change).
- [ ] Manual check: right-click `employee.messy_employee_dataset` → Evaluate (expect several yellow or red columns); then right-click `remote_work` → Evaluate and confirm with `?includeStale=true` that its earlier issues are `stale`.
- [ ] SPEC updates (your files):
  - **Data quality SPEC:** `get` → `post`; 60 s → 120 s; the results endpoint is on the data quality service; red is 5 or more; add `stale` and the extra columns and table.
  - **Agent SPEC:** the `persona` option.
  - **Databases SPEC:** the two tables.
