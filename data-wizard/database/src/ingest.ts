import { mkdirSync, rmSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { CACHE_DIR, DATASETS, DEFAULT_DATASETS_DIR, csvFilesFor, rawSchemaFor } from "./datasets";
import { runPsql } from "./psql";
import {
  buildCopySql,
  buildRawTableSql,
  firstLine,
  hasBareCarriageReturns,
  parseCsvLine,
  toColumnNames,
  toIdentifier,
} from "./sql";

/** COPY cannot parse CR-only line endings, so such files are rewritten into the cache. */
async function loadableCopy(csv: string, schema: string, table: string): Promise<string> {
  const text = await Bun.file(csv).text();
  if (!hasBareCarriageReturns(text)) return csv;
  const normalized = join(CACHE_DIR, `${schema}.${table}.csv`);
  await Bun.write(normalized, text.replace(/\r\n?/g, "\n"));
  return normalized;
}

async function main(): Promise<void> {
  const datasetsDir = process.env.DATASETS_DIR ?? DEFAULT_DATASETS_DIR;
  rmSync(CACHE_DIR, { recursive: true, force: true });
  mkdirSync(CACHE_DIR, { recursive: true });

  for (const dataset of DATASETS) {
    const schema = rawSchemaFor(dataset.name);

    for (const csv of csvFilesFor(dataset, datasetsDir)) {
      const table = toIdentifier(basename(csv, extname(csv)));
      const header = firstLine(await Bun.file(csv).slice(0, 64 * 1024).text());
      const columns = toColumnNames(parseCsvLine(header));
      await runPsql(buildRawTableSql(schema, table, columns));
      await runPsql(buildCopySql(schema, table, columns), await loadableCopy(csv, schema, table));
      const count = (await runPsql(`SELECT count(*) FROM "${schema}"."${table}"`)).trim();
      console.log(`[ingest] ${schema}.${table}: ${count} rows, ${columns.length} columns`);
    }
  }
}

await main();
