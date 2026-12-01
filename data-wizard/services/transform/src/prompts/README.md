# Prompts

Everything the transform service tells the model lives in this folder. The wording is in plain text files (`.md`, `.json`, `.yaml`). The `.ts` files only turn data into the values the text files' `{{placeholders}}` need.

To tweak the prompt, edit a text file, preview it, and run the tests:

```sh
bun run prompt:preview   # print exactly what is sent, for a built-in example table
bun run check            # typecheck + lint + unit tests (catches broken placeholders and macros)
```

Under `bun run dev` (`bun --hot`), saving a text file reloads the service right away.

```mermaid
flowchart LR
  subgraph text["Text files (edit these)"]
    fix["fix.md"]
    cur["current.md / current-none.md"]
    sample["sample.md / sample-empty.md"]
    repair["repair.md"]
    example["example-reply.json"]
    macros["macros.yaml"]
  end
  subgraph code["Code (fills placeholders)"]
    bp["build-prompt.ts"]
    mc["macro-catalog.ts (validates)"]
    os["output-schema.ts"]
  end
  macros --> mc --> bp
  fix & cur & sample & repair & example --> bp
  bp --> msg["fix and repair messages"]
  os --> schema["structured-output schema"]
  mc --> compile["../compile (macro expansion)"]
```

## Files

| File | What it is | Sent as |
|---|---|---|
| `fix.md` | The fix message: the issues, the table, its current version, the sample, the tables it may read, the rules, the macros, and the reply format | The chat message |
| `current.md` | The table's current virtual template, to be edited in place | `{{current}}` in `fix.md` |
| `current-none.md` | Used when the table has no virtual version yet | `{{current}}` in `fix.md` |
| `sample.md` / `sample-empty.md` | The sample section, with rows or without | `{{sample}}` in `fix.md` |
| `repair.md` | The message for a reply that failed to parse, validate, compile, or check | A follow-up message |
| `example-reply.json` | The example reply. Format it however you like: it is sent compact. A test checks that it parses and compiles. | `{{exampleReply}}` in `fix.md` |
| `macros.yaml` | The macros a template may call, instead of SQL functions: name, description, parameters, and the SQL template | `{{macros}}` in `fix.md` (names and descriptions only). Also expanded by `../compile/`, and exported to dbt. |
| `settings.ts` | The most tables per fix (10), the longest summary (500), the longest base name (55), and the longest issue evidence shown (300) | — |
| `templates.ts` | Loads the text files and fills placeholders | — |
| `build-prompt.ts` | Values for `fix.md`, `current*.md`, `sample*.md`, and `repair.md` | — |
| `macro-catalog.ts` | Loads and validates `macros.yaml` | — |
| `output-schema.ts` | The strict structured-output schema sent when each agent session is created | The session's `outputSchema` |

## Placeholders

`{{name}}` (no spaces) is replaced with a value. Each template must use exactly the values the code gives it: an unknown or missing placeholder fails `bun run check`. Text like `{{ source('schema', 'table') }}`, with spaces and parentheses, is **not** a placeholder, so `fix.md` can show the agent its own template syntax.

| Template | Placeholder | Value |
|---|---|---|
| `fix.md` | `{{targetDescription}}` | `column "status" of table "employee"."messy"`, or `table "employee"."messy"` |
| | `{{issues}}` | One line per active issue: `- "<column>": <issueId> (<name>). <description> Evidence: <attributes JSON>` |
| | `{{schema}}`, `{{table}}` | The target table |
| | `{{tableColumns}}` | The original columns, one per line, with key and not-null flags |
| | `{{current}}` | `current.md` or `current-none.md`, filled |
| | `{{sample}}` | `sample.md` or `sample-empty.md`, filled |
| | `{{otherTables}}` | The target schema's other tables with their columns, then other schemas' tables by name |
| | `{{virtualTables}}` | Current virtual tables a `ref()` may name, with their served `_virtual` names and columns |
| | `{{macros}}` | One line per macro: `name(parameters): description` |
| | `{{exampleReply}}` | `example-reply.json`, compact |
| `current.md` | `{{schema}}`, `{{table}}`, `{{sqlTemplate}}` | The table's current virtual template |
| `current-none.md` | `{{schema}}`, `{{table}}` | — |
| `sample.md` | `{{rowCount}}`, `{{columns}}`, `{{rows}}` | One JSON array per row, values cut to `TF_SAMPLE_VALUE_CHARS` |
| `repair.md` | `{{errors}}` | One `- <error>` line per problem |

## Rules for safe edits

- **The reply shape** is enforced by `output-schema.ts` and read by `../changes/parse-reply.ts`: `summary`, then `tables` with `schema`, `name`, `mode`, `sql`, and `primaryKey`. `example-reply.json` must keep matching it.
- **`macros.yaml`** is validated at startup:
  - names are `snake_case`, unique, and not `source` or `ref`;
  - every parameter is used as `{{ parameter }}`, and the template uses no other `{{ … }}`.

  A macro's SQL must **never raise an error** on bad data (use `CASE WHEN <pattern> THEN <cast> END`). `tests/integration/macros.test.ts` runs every macro on Postgres; add a case there for a new macro. Arguments are SQL expressions inserted as is, and a parameter may appear more than once.
- **The errors in the repair message** come from code (parsing, validation, the compiler, and the warehouse check), because they describe what went wrong.
- **The transformer's system prompt** belongs to the agent service (`data-wizard/services/agent/src/agent/transformer.ts`).

## Tests

| Test (`tests/unit/prompts/`) | Covers |
|---|---|
| `templates.test.ts` | Each file's exact placeholder list |
| `macro-catalog.test.ts` | The committed macros load and expand; bad entries are rejected with clear messages |
| `build-prompt.test.ts` | The fix message (issues, sample, current version, other and virtual tables, macros, example) and the repair message |
| `example-reply.test.ts` | The example parses, matches the schema's fields, and compiles |
| `output-schema.test.ts` | Strict objects and the mode enum |

## Dependencies

None. Text files are imported with Bun's text loader, `macros.yaml` is parsed with `Bun.YAML`, and `example-reply.json` uses the normal JSON import.
