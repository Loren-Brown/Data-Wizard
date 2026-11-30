# Prompts

Everything the data quality service tells the model lives in this folder. The wording is in plain text files (`.md`, `.sql`, `.json`, `.yaml`). The `.ts` files only turn data into the values the text files' `{{placeholders}}` need.

To tweak the prompt, edit a text file, preview it, and run the tests:

```sh
bun run prompt:preview   # print exactly what is sent, for a built-in example table
bun run check            # typecheck + lint + unit tests (catches broken placeholders and catalog entries)
```

Under `bun run dev` (`bun --hot`), saving a text file reloads the service right away.

```mermaid
flowchart LR
  subgraph text["Text files (edit these)"]
    eval["evaluation.md"]
    sample["sample.md / sample-empty.md"]
    fix["fix.md"]
    example["example-reply.json"]
    catalog["catalog.yaml"]
    sql["queries/*.sql"]
  end
  subgraph code["Code (fills placeholders)"]
    bp["build-prompt.ts"]
    bq["build-queries.ts"]
    cat["catalog.ts (validates)"]
    schema["output-schema.ts"]
  end
  sql --> bq --> bp
  catalog --> cat --> bp
  cat --> schema
  eval & sample & fix & example --> bp
  bp --> msg["evaluation and fix messages"]
  schema --> out["structured-output schema"]
```

## Files

| File | What it is | Sent as |
|---|---|---|
| `evaluation.md` | The evaluation message: table, columns, sample, steps, queries, checks, reply format | The chat message, one per batch |
| `sample.md` | The sample section, when there are rows | `{{sample}}` in `evaluation.md` |
| `sample-empty.md` | The sample section, when the table is empty | `{{sample}}` in `evaluation.md` |
| `fix.md` | The "fix your reply" message | A follow-up message when a reply is malformed |
| `example-reply.json` | The example reply. Format it however you like: it is sent compact, on one line. | `{{exampleReply}}` in `evaluation.md` |
| `catalog.yaml` | Every issue: id, name, description, weight, the **check** question, and the attributes asked for | `{{checks}}` in `evaluation.md`; also scoring and storage |
| `queries/aggregate.sql` | Query 1: rows, nulls, blanks, and distinct values per column | `{{aggregateQuery}}` in `evaluation.md` |
| `queries/top-values.sql` | Query 2: the most common values per column | `{{topValuesQuery}}` in `evaluation.md` |
| `settings.ts` | `TOP_VALUES` (5, values per column in query 2) and `MAX_EXAMPLES` (3, examples kept per issue) | — |
| `templates.ts` | Loads the text files and fills placeholders | — |
| `build-prompt.ts` | Values for `evaluation.md`, `sample*.md`, and `fix.md` | — |
| `build-queries.ts` | Values for the SQL files: quoted names and the `VALUES` list | — |
| `catalog.ts` | Loads and validates `catalog.yaml` | — |
| `output-schema.ts` | The structured-output schema sent when each agent session is created | The session's `outputSchema` |

## Placeholders

`{{name}}` is replaced with a value. Each template must use exactly the values the code gives it: an unknown placeholder (a typo) or a missing one fails `bun run check` with the file and placeholder named. Braces that don't form `{{name}}` are left alone. When a placeholder is the first thing on its line, every line of a multi-line value gets that line's indent.

| Template | Placeholder | Value |
|---|---|---|
| `evaluation.md` | `{{schema}}`, `{{table}}` | The table being checked |
| | `{{tableColumns}}` | Every column of the table, one per line: `- "id" integer, primary key, not null` (format in `build-prompt.ts`, `columnLine`) |
| | `{{checkColumns}}` | The batch's columns, quoted and comma-separated |
| | `{{sample}}` | `sample.md` or `sample-empty.md`, filled |
| | `{{aggregateQuery}}`, `{{topValuesQuery}}` | The two SQL files, filled |
| | `{{checks}}` | One line per catalog entry: `- <issueId>: <check> Attributes: <a>, <b>.` (format in `build-prompt.ts`, `checkLine`) |
| | `{{exampleReply}}` | `example-reply.json`, compact |
| `sample.md` | `{{rowCount}}`, `{{checkColumns}}` | Sample rows shown; the batch's columns |
| | `{{rows}}` | One JSON array per row, in `{{checkColumns}}` order. Values are cut to `DQ_SAMPLE_VALUE_CHARS`. |
| `fix.md` | `{{errors}}` | One `- <error>` line per problem found in the reply |
| `queries/aggregate.sql` | `{{table}}` | `"schema"."table"`, quoted |
| | `{{values}}` | One `('<column>', t."<column>"::text)` row per column, unpivoting the table into `v(col, val)` |
| `queries/top-values.sql` | `{{table}}`, `{{values}}` | As above |
| | `{{topValues}}`, `{{valueChars}}` | `TOP_VALUES`, and `DQ_SAMPLE_VALUE_CHARS` |

## Rules for safe edits

- **The SQL files** must stay a single `SELECT` with no semicolon. The agent's `getData` tool wraps each query as `SELECT * FROM (<query>) AS q LIMIT n` in a read-only transaction. Keep reading the table through `v.col` and `v.val`. `tests/integration/profile-queries.test.ts` runs both queries against Postgres.
- **`catalog.yaml`** is validated when the service starts. Each entry needs:
  - `issueId` in lower snake case, unique;
  - non-empty `name`, `description` and `check`;
  - a `weight` from 0 to 5;
  - an `attributes` list, which may be `[]`.

  Changing an `issueId` orphans results already stored under the old id. The `missing_values_*` ids must stay, because scoring uses them (see `../evaluation/scoring.ts`).
- **The reply shape can't be changed from here alone.** It is enforced by `output-schema.ts` and read by `../evaluation/parse-reply.ts`: `columns` with issues, `clean`, and name/value attributes. `example-reply.json` must keep matching it; a unit test checks.
- **The model-facing error messages** in the fix message come from `../evaluation/parse-reply.ts`, because they describe what went wrong.
- **The Inspector's system prompt** belongs to the agent service (`data-wizard/services/agent/src/agent/inspector.ts`), not to this service.

## Tests

| Test (`tests/unit/prompts/`) | Covers |
|---|---|
| `templates.test.ts` | Filling: typos, unused values, no re-scanning, indents. Each file's exact placeholder list. |
| `catalog-file.test.ts` | The committed catalog loads. Bad entries are rejected with clear messages. |
| `build-prompt.test.ts` | The evaluation and fix messages: sample, queries, steps, compact reply format |
| `build-queries.test.ts` | Quoting and the `VALUES` list |
| `example-reply.test.ts` | The example reply is a valid reply with catalog ids |
| `output-schema.test.ts` | Enums and strict objects |

`tests/unit/preview-prompt.test.ts` runs the preview command.

## Dependencies

None. Text files are imported with Bun's text loader (`with { type: "text" }`), and `catalog.yaml` is parsed with `Bun.YAML`.
