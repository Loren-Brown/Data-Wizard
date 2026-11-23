# database - Initial Test Cases

Mock databases (renamed from `warehouse/` on 2026-11-22): a Postgres container with the
`warehouse` and `users` databases, plus Bun/TypeScript tooling that ingests the CSV
example datasets into raw tables and applies AI-generated, committed typed schemas.
xlsx workbooks in `Example Datasets/` are intentionally ignored.

## src/sql.ts (pure SQL builders)
- [ ] `toIdentifier` lowercases, snake-cases, and strips punctuation (`"Join Date"` -> `join_date`).
- [ ] `toIdentifier` prefixes identifiers that start with a digit (`"2020 Sales"` -> `c_2020_sales`).
- [ ] `toIdentifier` falls back to `col_<n>` for empty headers.
- [ ] `parseCsvLine` handles quoted fields, embedded commas, and escaped quotes.
- [ ] `parseCsvLine` strips a UTF-8 BOM from the first field.
- [ ] `toColumnNames` de-duplicates repeated headers (`id`, `id_2`).
- [ ] `buildRawTableSql` emits `CREATE SCHEMA IF NOT EXISTS`, `DROP TABLE IF EXISTS`, and a `CREATE TABLE` with every column typed `text`.
- [ ] `buildCopySql` emits `COPY ... FROM STDIN WITH (FORMAT csv, HEADER true)` with the column list.

- [ ] `firstLine` splits on LF, CRLF, or bare CR.
- [ ] `hasBareCarriageReturns` detects CR-only files (which `COPY` cannot parse) but not CRLF/LF.

## src/datasets.ts (dataset manifest + discovery)
- [ ] Every manifest source (CSV file or directory) exists in `Example Datasets/`.
- [ ] Every dataset resolves to at least one CSV.
- [ ] A single-file source resolves to just that file.
- [ ] `rawSchemaFor("movielens")` returns `raw_movielens`.
- [ ] `findCsvFiles` returns only `.csv` files, recursively, skipping `__MACOSX` and dotfiles.
- [ ] No manifest entry references an `.xlsx` file.

## src/schema-prompt.ts (AI schema generation helpers)
- [ ] `buildSchemaPrompt` includes the raw table name, target schema, column list, and sample rows.
- [ ] `extractSql` strips Markdown code fences from model output.
- [ ] `extractSql` returns plain SQL unchanged (trimmed).
- [ ] `schemaFileName` produces `<dataset>__<table>.sql`.

## Shell scripts (manual / setup.sh verification)
- [ ] `scripts/reset.sh` leaves a fresh, healthy Postgres container with an empty volume.
- [ ] `scripts/ingest.sh` loads every CSV into `raw_<dataset>.<table>` with row counts matching the files.
- [ ] `scripts/apply-schemas.sh` applies each committed `schemas/*.sql` in its own transaction and warns (does not abort) on failure.

## Service roles and users database (approved 2026-11-22)
Integration checks in `scripts/verify.sh`, run by `setup.sh` after ingest:
- [x] `warehouse_svc` can read the ingested warehouse data (employee row count > 0).
- [x] The default user `loren.brown@realfakedomain.com` exists in `users` with `dark_mode = true`.
- [x] `warehouse_svc` is refused ("permission denied for database") when connecting to `users`.
- [x] `users_svc` is refused when connecting to `warehouse`.
