# Plan: Faster Data Quality Checks

- **Created:** 2026-11-30 11:10 PST · **Revised:** 2026-11-30 (open questions answered; see §6)
- **Status:** IMPLEMENTED (2026-11-30). A manual check with a real OpenRouter key is pending; see §7.
- **Source:** the developer's request (2026-11-30): "the agent service is slow". Chosen items: pass the schema and a data sample; spell out the queries; parallel tool calls; structured output; plus all of suggestions 3 (smaller prompt and reply), 4 (parallel column batches) and 6 (measure).
- **Builds on:** `2026-11-29_2331_data-quality-service.md` (IMPLEMENTED) and `2026-11-29_2147_agent-service.md` (IMPLEMENTED).
- **Spec check:** `data-wizard/services/dataQuality/SPEC.md`. The checklist, catalog, scoring, colours, storage, and endpoints are unchanged. Only how the agent is asked, and how many agents are asked at once, changes.

> **Not a secure service.** Unchanged: the data quality and agent services have no authentication (POC). The new `outputSchema` session field is one more thing any local caller can send; the README notices stay as they are.

---

## 1. High level change description

Today a check is one Inspector conversation that explores freely. It calls `getTableSchema`, then several `getData` calls, and each call is another model round trip (up to 20). It writes a long JSON reply (every column, `kinds`, unbounded evidence), and is re-prompted when the JSON is malformed.

After this change, a check works like this:

1. **The data quality service fetches context up front.** It already has the table description (names and types). It also fetches a **data sample** (`POST /warehouse/data`, `DQ_SAMPLE_ROWS`, default 20) once per check.
2. **The service splits the columns into batches** (`DQ_BATCH_COLUMNS`, default 8) and runs them **in parallel**, at most `DQ_CONCURRENCY` (default 3) at a time. Each batch is its own Inspector session. A column check is one batch.
3. **Each batch's prompt includes:**
   - the schema of the **whole table**, so table-level checks such as `money_missing_currency` can see every column;
   - the columns to judge;
   - the sample values for those columns;
   - **two ready-made SQL queries**, built by the service with safely quoted identifiers:
     - **Q1, the aggregate query:** one row covering every batch column (row count, nulls, blanks for text, distinct count);
     - **Q2, the top-values query:** one row per batch column with its 5 most common values (text cut to 60 characters) as JSON.
   - **The steps:** run Q1 and Q2 together (one turn, with parallel tool calls); run **one more query only if** the sample, Q1 and Q2 can't decide a check (for example, an email regex count); then answer.
4. **Inspector runs use structured output.** The data quality service sends a JSON schema when it creates the session (`outputSchema`). The agent service sets it as the Inspector's `outputType` (strict `json_schema`), and OpenRouter makes the model follow it. Column names and issue ids are `enum`s, so unknown columns or ids can't appear. The fix-up loop stays as a fallback for models that ignore `response_format`, with `DQ_FIX_ATTEMPTS` lowered to 1.
5. **Inspector runs turn on parallel tool calls** (`modelSettings.parallelToolCalls: true`).
6. **A smaller reply:**
   - `kinds` is removed (nothing uses it);
   - only columns **with issues** are listed, and `clean` lists the rest;
   - evidence is at most 3 example values per issue, rates are numbers, and attributes are `{name, value}` pairs;
   - the catalog lines lose their repeated filler, and the example JSON is compact.
7. **Results are merged.** All batches must succeed. The merged result is saved in **one transaction**, as today. If any batch fails or the timeout fires, the other batches are cancelled, every session is closed, and nothing is saved.
8. **Measurement.**
   - The agent's `done` frame gains `usage: {requests, inputTokens, outputTokens}`.
   - For each check, the data quality service logs one line: target, batch count, and total time. For each batch it logs columns, model requests, tool calls, fix attempts, tokens, time to the first frame, and time.
   - The check response gains no fields; logging only.

**Expected effect:** a batch usually takes 2 model requests (run Q1 and Q2, then answer) instead of many. Batches run at the same time, and the reply is a fraction of today's size. The numbers from item 8 will confirm this.

### Agent service changes (small)
- `POST /agent/session` accepts an optional `outputSchema: {name, schema}`, **only with `persona: "inspector"`** (otherwise `400`). It must be a JSON object under 32 KB with a name matching `^[A-Za-z0-9_-]{1,64}$`. It is stored on the session.
- `createInspector(mcp, model, outputSchema?)`:
  - sets `outputType: {type: "json_schema", name, strict: true, schema}` when a schema is given;
  - always sets `modelSettings: {parallelToolCalls: true}`.
- The Inspector instructions now say: use the schema, sample, and queries in the message; **don't call `getTableSchema`**; run the given queries, add at most one more only when needed, then answer.
- `AGENT_INSPECTOR_MAX_TURNS` default: 20 → **8** (decision 2). The steps need about 3 turns, so 8 leaves room for one extra query and a fix-up, while a wandering run fails fast.
- `run-turn.ts`: `done.finalOutput` is already JSON-stringified when it is an object (structured output). It adds `usage` from the run's `state.usage`. Gandolf behaves as before (no schema, and parallel tool calls stay at the provider default).

### Reply format (enforced by the schema; `parse-reply.ts` checks the same shape as a fallback)
```json
{"columns":[{"column":"status","issues":[{"issueId":"status_synonymous_values","attributes":[{"name":"groups","value":"[[\"Active\",\"active\"]]"}]}]}],"clean":["employee_id"]}
```
- `column` and `clean[]` are `enum`s of the batch's columns, and `issueId` is an `enum` of the catalog ids.
- `value` is a string. The service decodes it with `JSON.parse`, keeping the plain string when that fails, so stored `attributes` look as they do today.
- Every batch column must appear exactly once, in `columns` or in `clean`. The schema can't express this, so `parse-reply.ts` checks it and the fix loop handles it.

### New and changed configuration (data quality `.env.example`)
| Variable | Default | Meaning |
|---|---|---|
| `DQ_SAMPLE_ROWS` | `20` | Sample rows sent to the agent (1–100) |
| `DQ_BATCH_COLUMNS` | `8` | Most columns per agent session (1–40) |
| `DQ_CONCURRENCY` | `3` | Most agent sessions at once per check (1–10) |
| `DQ_FIX_ATTEMPTS` | `2` → **`1`** | Fix-up re-prompts per batch |
| `DQ_SAMPLE_VALUE_CHARS` | `60` | Longest sample or top value sent (text is cut, with `…`) |

`DQ_TIMEOUT_MS` (120 s) stays, shared by all batches. `DQ_MAX_COLUMNS` (40) stays.

---

## 2. Change implementation checklist

Work test-first: each step starts with its tests (see §5).

**Agent service** (`data-wizard/services/agent/`)
- [x] `types.ts` and `session-store.ts`: optional `outputSchema` on the session.
- [x] `validation.ts` `parseSessionCreate`: parse and validate `outputSchema` (inspector only, object, size, name).
- [x] `session-service.ts` and `handlers/session.ts`: pass it through.
- [x] `agent/inspector.ts`: `outputType` and `parallelToolCalls`; new instructions.
- [x] `agent/run-turn.ts` and `chat/protocol.ts`: `usage` on `done`.
- [x] `.env.example` and `config.ts`: `AGENT_INSPECTOR_MAX_TURNS=8`.
- [x] `openapi.yaml` (`SessionCreate.outputSchema`, `done.usage`) and `README.md` (including the new turn limit).

**Data quality service** (`data-wizard/services/dataQuality/`)
- [x] `warehouse-client.ts`: `sample(connectionId, schema, table, rows)` → `POST /warehouse/data` (`404` → `null`).
- [x] New `profile-queries.ts`: builds Q1 and Q2 for a batch with quoted identifiers (`"` doubled), casting to `::text` for distinct and top values, and counting blanks only for text-like types.
- [x] New `output-schema.ts`: builds the strict JSON schema for a batch (column and issue-id enums).
- [x] `prompt.ts`: new prompt (table schema, batch columns, sample, Q1 and Q2, steps, compact catalog and example); a shorter fix prompt.
- [x] `parse-reply.ts`: the new shape (`columns` with issues, `clean`, `{name, value}` attributes decoded, each column exactly once, at most 3 examples kept).
- [x] `agent-client.ts`: `startConversation(connectionId, signal, outputSchema)`; `send` returns `{text, usage, toolCalls, firstFrameMs}`.
- [x] New `batches.ts`: split columns, run batches with a concurrency limit, cancel the rest on the first failure.
- [x] `evaluator.ts`:
  - fetch the sample once;
  - run the batches;
  - merge them;
  - score and save once, as today;
  - log the timing line;
  - keep the duplicate guard and the shared timeout.
- [x] `config.ts` and `.env.example`: the new variables; `DQ_FIX_ATTEMPTS=1`.
- [x] `README.md`: update "How a check works" and the sequence diagram (sample, batches in parallel, structured output); add the configuration rows and a "Speed and logging" section.
- [x] `openapi.yaml`: no route changes. The description mentions batching.

**Shared docs**
- [x] `data-wizard/services/README.md`: one line on the batching and parallelism.
- [x] Plan: set `Status: IMPLEMENTED` and add notes. Add a prompt-history row.
- [x] No new dependencies, so `DEPENDENCIES.md` doesn't change. No new scripts, so `setup.sh` and `start.sh` don't change.

---

## 3. High level test change description

- **Agent unit tests:**
  - session creation with and without `outputSchema`, and the validation errors;
  - the Inspector built with `outputType` and `parallelToolCalls`, and Gandolf without them;
  - `done` carrying `usage`, using `ScriptedModel`;
  - structured output that arrives as an object and is sent as JSON text.
- **Data quality unit tests:**
  - pure tests for the profile queries (quoting, text and non-text types, odd names), the output schema (enums, strict shape), the prompt (contains the sample, Q1 and Q2, and the steps; no `kinds`; compact) and the new reply parser;
  - batch runner tests for the split sizes, the concurrency limit, merging, and cancelling the others on the first failure or timeout;
  - the fake agent service is extended to record `outputSchema`, return `usage`, and support a per-session delay, so parallelism and timing can be checked.
- **Data quality integration tests:** the full HTTP path, with a table wider than one batch, against the fake agent and the real database, saving once.
- **App:** no changes. The response shape is the same.

## 4. Test change edge case summary

- A table with exactly `DQ_BATCH_COLUMNS` columns makes one batch; `+1` makes two, the second with one column.
- `DQ_CONCURRENCY=1` runs batches one after another; the result is the same as running them in parallel.
- One batch fails (agent error, `agent_output_invalid`, `409 agent_not_configured`): the others are cancelled, every session is closed, nothing is saved, and the first error is returned.
- The timeout fires during batch 2 of 3: `504`, every session is closed, nothing is saved.
- An empty table (sample has 0 rows): the prompt says so; the check still runs.
- Column names with quotes, spaces, upper case, or reserved words are quoted correctly in Q1 and Q2 (also tested against Postgres in integration).
- Non-text types (json, arrays, bytea, numeric) are cast to text for distinct counts and top values; blanks are counted only for text-like types.
- Long sample values are cut to `DQ_SAMPLE_VALUE_CHARS` with `…`; null values appear as `null`.
- A reply lists a column in both `columns` and `clean`, or misses a column: the fix prompt names it; after 1 attempt, `502`.
- An attribute `value` that isn't valid JSON is kept as a string; more than 3 examples are cut to 3.
- The model ignores structured output and wraps the JSON in prose: the fallback parser still accepts it.
- `outputSchema` sent with `persona: "gandolf"`, or too large, or with a bad name: `400`.
- `usage` missing from `done` (older agent): the log shows `?`; the check still works.
- A column check is one batch, and the whole-table schema is still in its prompt.

## 5. Test change implementation checklist

- [x] `agent/tests/unit/persona.test.ts`: `outputType` and `parallelToolCalls` on the Inspector, and none on Gandolf.
- [x] `agent/tests/unit/sessions.test.ts`: `outputSchema` accepted and stored; `400` cases.
- [x] `agent/tests/unit/chat.test.ts`: `done.usage`; a structured `finalOutput` is stringified.
- [x] `agent/tests/unit/config.test.ts`: the Inspector turn limit defaults to 8.
- [x] `agent/tests/unit/openapi.test.ts`: updated by the spec change (route match unchanged).
- [x] `dataQuality/tests/helpers/fake-agent.ts`: record `outputSchema`, send `usage`, per-session delay, and count concurrent sessions.
- [x] `dataQuality/tests/helpers/fakes.ts`: a fake warehouse `sample`.
- [x] New `dataQuality/tests/unit/profile-queries.test.ts` and `output-schema.test.ts`.
- [x] `dataQuality/tests/unit/prompt-and-parse.test.ts`: rewritten for the new prompt and reply.
- [x] New `dataQuality/tests/unit/batches.test.ts`: split, concurrency, cancel on failure.
- [x] `dataQuality/tests/unit/evaluate.test.ts`: sample fetched once, batches merged, a single save, the timing log, the timeout across batches, and the `404` from the sample.
- [x] `dataQuality/tests/unit/config.test.ts`: the new variables and their ranges.
- [x] `dataQuality/tests/integration/server.test.ts`: a wide table across batches; Q1 and Q2 run against Postgres with awkward column names.
- [x] Docs: the test tables in the agent and data quality READMEs.
- [x] Run `bun run check` in agent and dataQuality, both integration suites, and the app suite (no change expected).

---

## 6. Decisions (2026-11-30)

| # | Question | Answer | Effect on the plan |
|---|---|---|---|
| 1 | Attribute shape | **Name/value pairs** | Attributes are `{name, value}` pairs with JSON-text values, decoded by the service (§1, "Reply format"). |
| 2 | Inspector max turns | **8** | `AGENT_INSPECTOR_MAX_TURNS` default drops from 20 to 8 (agent `.env.example`, `config.ts` default, README). |
| 3 | Concurrency | **3** | `DQ_CONCURRENCY=3` |

## 7. Implementation notes

**Deviations and additions**
- **Chat message limit raised from 8,000 to 32,000 characters** (agent `MAX_MESSAGE_CHARS`; OpenAPI and README updated). A prompt with the table schema, a 20-row sample, both queries, and the catalog can exceed 8,000 characters. This wasn't in the plan but is needed for it. A test pins the new limit.
- **`outputSchema` size limit:** 32,000 serialized characters.
- **`upstream.ts`** gained a `postJson` helper for the warehouse sample call.
- **Timing lines** are logged only for checks that reach the agent (started at least one batch). Validation and lookup failures aren't logged.
- **Bun returns Postgres `count(*)` values as strings**, so the integration test expects `"3"`, not `3`. The agent sends query results to the model as JSON either way.

**Results**
- Agent: 122 unit tests, and 16 integration (1 skipped, the live-model smoke test).
- Data quality: 124 unit and 9 integration.
- App: 184 (no changes).
- All pass. Typecheck and lint are clean in both services.

**Manual check of the queries**
- Both profiling queries were run once through the agent's real `getData` runner (read-only wrapper, `$1` row limit) against `demo-warehouse` `movie.movies`.
- Query 1 returned one row per column; query 2 returned top values with counts (for example, `genres`: Drama 1053, Comedy 946).

**Still to do (manual)**
- Restart the services (`./stop.sh`, then `./start.sh`). The agent service must be restarted to accept `outputSchema` and longer messages.
- Run **Evaluate** with a real OpenRouter key and read the `[data-quality]` timing line in the data quality service's output. Expect about 2–3 requests per batch.
- **If the model doesn't support `response_format: json_schema` together with tools** (OpenRouter varies by model and provider), the reply may come back as plain text. The parser and one fix attempt are the fallback. The timing line's fix count shows this.
