# Plan: Data Quality Prompt Folder and `src/` Layout

- **Created:** 2026-11-30 12:30 PST · **Revised:** 2026-11-30 (decisions; see §6)
- **Status:** IMPLEMENTED (2026-11-30)
- **Source:** the developer's request (2026-11-30): put all of the data quality service's prompt engineering in one directory, make it very easy to tweak by hand, and organize `src/` so it isn't a large flat list.
- **Builds on:** `2026-11-30_1110_data-quality-speed-up.md` (IMPLEMENTED).
- **Scope:** the data quality service only. The agent service, including the Inspector's own system prompt, is not changed.
- **Spec check:** `data-wizard/services/dataQuality/SPEC.md`. Behaviour doesn't change: the same endpoints, checks, scoring, storage, and prompt content, word for word. This plan only moves code and turns prompt text into editable files.

---

## 1. High level change description

### Today
The data quality service's prompt engineering is spread across 6 files in a flat `src/` of 20 files:

| Where | Prompt piece |
|---|---|
| `prompt.ts` | The user message, the example reply, sample formatting, and the fix message (as TypeScript template strings) |
| `catalog.ts` | The wording of each check, and its attributes |
| `profile-queries.ts` | The two SQL queries |
| `output-schema.ts` | The structured-output schema |
| `parse-reply.ts` | The error messages that the fix message sends to the model |
| `evaluator.ts` | `TOP_VALUES`, and the conversation flow |

To tweak a sentence you have to find it inside TypeScript, escape backticks, and work out what fills each `${…}`.

### After: a `src/prompts/` folder where the text lives in plain files

```
src/prompts/
  README.md            how the prompt is put together, every placeholder, how to preview and test a change
  evaluation.md        the evaluation message, with {{placeholders}}
  fix.md               the "fix your reply" message
  example-reply.json   the example reply shown to the model
  catalog.yaml         every check: id, name, description, weight, check wording, attributes
  queries/
    aggregate.sql      query 1, with {{table}} and {{values}}
    top-values.sql     query 2, with {{table}}, {{values}}, {{topValues}}, {{valueChars}}
  settings.ts          prompt numbers: TOP_VALUES = 5, MAX_EXAMPLES = 3
  templates.ts         loads the files above, and fills placeholders (unknown or missing ones throw)
  build-prompt.ts      buildEvaluationPrompt, buildFixPrompt, formatSample (data → placeholders)
  build-queries.ts     quoting, and the VALUES list for the SQL templates
  catalog.ts           loads and validates catalog.yaml (typed CATALOG; bad file = startup error)
  output-schema.ts     the structured-output schema (built from the catalog)
```

- **The text lives in `.md`, `.sql`, `.json`, and `.yaml` files**, imported with Bun's native text and YAML imports (no new dependencies). You edit a sentence, a check, or a query without touching TypeScript. Under `bun run dev` (`--hot`), saving one of these files reloads the service.
- **Placeholders are plain `{{name}}`.** `templates.ts` replaces them. It throws when a template uses a name it wasn't given, or leaves one unused, so a typo fails a unit test instead of reaching the model.
- **`catalog.yaml`** keeps the whole issue entry together: its id, name, description, and weight (for scoring and storage), and its check wording and attributes (for the prompt). Tweaking a check and its weight is a single edit. `catalog.ts` validates the file when it loads: ids unique and lower snake case, weight 0–5, every field present. A broken file stops the service at startup with a clear message.
- **A preview command,** `bun run prompt:preview`, prints exactly what this service sends: the evaluation message, the fix message, and the output schema. It uses the built-in `employee.messy` example and needs no services (decision 4).
- **The model-facing error wording in `parse-reply.ts`** stays in code, because it is built from what went wrong. `prompts/README.md` points to it.

### Rest of `src/`: grouped by job

```
src/
  server.ts              entry point (unchanged)
  app.ts                 route table, CORS, errors
  config.ts              environment
  http.ts                HttpError, JSON responses
  types.ts               shared API and data types
  validation.ts          request body validation
  handlers/              health, evaluate, results, types (unchanged)
  prompts/               everything the model reads (above)
  evaluation/
    evaluator.ts         one check: lookups, batches, merge, save, timeout, timing line
    batches.ts           splitting and the concurrency limit
    conversation.ts      askAgent and the fix loop (moved out of evaluator.ts)
    timing.ts            BatchStats and the timing line (moved out of evaluator.ts)
    parse-reply.ts       reading and checking the reply
    scoring.ts           catalog issues and status
  clients/
    upstream.ts          shared fetch helpers
    users-client.ts
    warehouse-client.ts
    agent-client.ts
  storage/
    quality-repository.ts
    postgres-quality-repository.ts
```

- The root keeps only the service's own wiring: entry point, routes, config, HTTP, types, and validation. This matches the root of the other services.
- `evaluator.ts` (359 lines) shrinks to the check itself: the conversation and the timing line move into their own files.
- Every move is a rename plus updated imports. No logic changes, apart from `prompts/`.

### Out of scope
The Inspector's system prompt (`agent/src/agent/inspector.ts`) belongs to the agent service and stays there (decision 1). `prompts/README.md` notes in one line that it exists. The agent service isn't changed.

---

## 2. Change implementation checklist

Work test-first. Every move keeps the full suite green before the next one.

**Data quality: prompt folder**
- [x] `src/prompts/templates.d.ts`: module types for `*.md`, `*.sql`, and `*.json` text imports, and for `*.yaml`.
- [x] `templates.ts`: `fill(template, values)`, which throws on unknown or unused placeholders.
- [x] Move today's text, word for word, into `evaluation.md`, `fix.md`, `example-reply.json`, `queries/aggregate.sql`, and `queries/top-values.sql`.
- [x] `catalog.yaml` and a validating `catalog.ts` loader (same entries, same order).
- [x] `build-prompt.ts` and `build-queries.ts`: replace `prompt.ts` and `profile-queries.ts`, filling the templates.
- [x] `settings.ts`: `TOP_VALUES` (from `evaluator.ts`) and `MAX_EXAMPLES` (from `parse-reply.ts`).
- [x] Move `output-schema.ts` into the folder.
- [x] `src/prompts/README.md`:
  - a map of the files;
  - every placeholder and where its value comes from;
  - how to tweak, preview, and test;
  - what can't change without code: the reply shape, which must match `output-schema.ts` and `parse-reply.ts`;
  - a one-line note that the Inspector's system prompt lives in the agent service.

**Data quality: `src/` layout**
- [x] Create `evaluation/`, `clients/`, `storage/`, and move the files (`git mv`) with updated imports.
- [x] Split `conversation.ts` and `timing.ts` out of `evaluator.ts`.

**Tooling and docs**
- [x] `scripts/preview-prompt.ts` and a `prompt:preview` package script.
- [x] `tsconfig.json` and `eslint.config.js`: include the new folders and the `scripts/` folder.
- [x] Service `README.md`: an updated code layout table and a short "Tweaking the prompt" section pointing to `src/prompts/README.md`. Update the file names in "How a check works".
- [x] `tests/README` sections in the service README; the plan status; a prompt-history row.
- [x] No new dependencies, so `DEPENDENCIES.md` doesn't change. No new run or setup scripts, so `setup.sh` and `start.sh` don't change.

---

## 3. High level test change description

- **Moves:** the existing tests change only their import paths. They must pass unchanged, which proves the moves didn't change behaviour.
- **"Same prompt" check:** before the move, the current `buildEvaluationPrompt`, `buildFixPrompt`, and both queries are rendered for fixed inputs and saved as expected text under `tests/unit/prompts/fixtures/`. After the move, the template-built versions must match that text exactly. Once the move is done, the fixtures are deleted. Later tweaks are meant to change the text, and keeping the fixtures would make every tweak fail a test.
- **New prompt-folder tests:**
  - `fill` throws on an unknown or unused placeholder;
  - every template's placeholders are exactly the ones `build-prompt.ts` and `build-queries.ts` provide;
  - `catalog.yaml` loads, and a broken copy is rejected with a clear message;
  - the example reply passes `parse-reply` and matches the output schema;
  - every catalog id appears in the rendered prompt.
- **Preview script:** a test runs it and checks that it prints all three sections.
- **Test layout:** `tests/unit/` gains `prompts/`, `evaluation/`, and `clients/` subfolders to match `src/`. `tests/integration/` and `tests/helpers/` stay as they are.

## 4. Test change edge case summary

- A template uses `{{tableColumn}}` (a typo for `tableColumns`): unknown placeholder, the test fails and names it.
- A template drops a placeholder that code still provides: the "unused value" error names it.
- `{{` appears in prompt text on purpose (for example, in the example JSON): the example reply is inserted as a value, so literal braces in values are never treated as placeholders.
- A placeholder's value contains `{{x}}` (a column named `{{x}}`): values are inserted once and never re-scanned.
- `catalog.yaml`:
  - duplicate id, or weight 6 or −1: rejected with a message naming the entry;
  - missing `check` text, or an empty attributes list: an empty list is allowed (`money_missing_currency` has none);
  - a YAML syntax error: rejected with the file name.
- A SQL template loses `{{values}}`: the placeholder check fails; the integration query test also fails.
- `bun --hot` reloads on `.md`, `.sql`, and `.yaml` changes (checked by hand and noted in the README, not unit tested).

## 5. Test change implementation checklist

- [x] Record the "same prompt" fixtures from the current code (first, before any move).
- [x] `tests/unit/prompts/templates.test.ts`, `catalog-file.test.ts`, `build-prompt.test.ts` (from today's `prompt-and-parse.test.ts`, prompt half), `build-queries.test.ts` (from `profile-queries.test.ts`), and `output-schema.test.ts` (moved). Add the "same prompt" test, then delete it after the move.
- [x] `tests/unit/evaluation/`: `parse-reply.test.ts` (parse half), `scoring.test.ts`, `batches.test.ts`, and `evaluate.test.ts` (moved, imports only).
- [x] `tests/unit/clients/`: none today. Client behaviour is covered through `evaluate.test.ts` and the fake agent.
- [x] `tests/unit/preview-prompt.test.ts`.
- [x] Integration: update imports; `profile-queries.test.ts` uses `build-queries.ts`.
- [x] Docs: the test table in the service README.
- [x] Run `bun run check` and the integration tests (data quality), and the agent and app tests (unchanged).

---

## 6. Decisions (2026-11-30)

| # | Question | Answer | Effect on the plan |
|---|---|---|---|
| 1 | System prompt location | **Only the data quality service's own prompt engineering; don't look outside it** | No agent change. The Inspector's system prompt stays in the agent service (out of scope). |
| 2 | Text files or TypeScript | **Text files** | `.md`, `.sql`, `.json`, and `.yaml` with `{{placeholders}}` |
| 3 | Catalog as YAML | **Yes** | The whole catalog, weights included, in `prompts/catalog.yaml` |
| 4 | Live preview | **The example is enough** | `bun run prompt:preview` uses the built-in example only |

## 7. Implementation notes

**How it went**
- **Before any move**, the old code's prompt, fix message, both queries, catalog, and output schema were recorded as fixtures. After the move, a "same prompt" test matched every one of them word for word, and was then deleted with its fixtures, as planned.
- **Files were moved with `git mv`** (the renames are staged) and imports rewritten. All 124 existing unit tests passed with only import changes, before any logic moved.

**Deviations and additions**
- **Sample section templates:** the sample section became two small templates, `sample.md` and `sample-empty.md`, so its wording is editable too.
- **Line formats stay in code:** the `{{tableColumns}}` and `{{checks}}` line formats are in `build-prompt.ts` (`columnLine`, `checkLine`) and documented in `prompts/README.md`.
- **Indent-aware filling:** when a placeholder is the first thing on its line, `fill` indents every line of a multi-line value. This keeps the SQL `VALUES` list aligned in both queries without code knowing the indent.
- **The type declarations file is `text-files.d.ts`, not `templates.d.ts`:** TypeScript ignores a `.d.ts` that shares a name with a `.ts` file.
- **YAML is imported as text** (`with { type: "text" }`) and parsed by `catalog.ts` with `Bun.YAML`, so syntax errors get the file name. Bun's own types declare `*.yaml` as `any`, hence one cast.
- **`example-reply.json`** uses the normal JSON import. It is pretty-printed in the file and sent compact.
- **Scoring constants:** `MISSING_VALUE_TIERS` and `MAX_STATUS` moved from the catalog to `evaluation/scoring.ts`. A catalog test checks the tier ids exist in `catalog.yaml`.
- **The preview script** loads `.env.example` and `.env` (`bun run prompt:preview`), so it uses the same sample settings as the service.
- **`tests/unit/`** now mirrors `src/` (`prompts/`, `evaluation/`). The parser tests are in their own file, `evaluation/parse-reply.test.ts`.

**Results**
- Data quality: 155 unit and 9 integration tests pass; typecheck and lint are clean.
- The agent and app weren't changed.
- **Hot reload checked:** under `bun --hot`, saving `sample-empty.md` reloaded the new text right away (then restored).
