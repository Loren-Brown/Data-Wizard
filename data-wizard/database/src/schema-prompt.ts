export interface SchemaPromptInput {
  dataset: string;
  rawSchema: string;
  table: string;
  columns: string[];
  sampleCsv: string;
}

export function buildSchemaPrompt(input: SchemaPromptInput): string {
  const source = `"${input.rawSchema}"."${input.table}"`;
  const target = `"${input.dataset}"."${input.table}"`;
  return [
    `You are a data engineer designing a typed PostgreSQL 16 table for a mock data warehouse.`,
    `The raw table ${source} stores every column as text. Columns: ${input.columns.join(", ")}.`,
    ``,
    `Sample rows (CSV):`,
    input.sampleCsv.trim(),
    ``,
    `Write PostgreSQL that:`,
    `1. Runs CREATE SCHEMA IF NOT EXISTS "${input.dataset}";`,
    `2. Runs DROP TABLE IF EXISTS ${target};`,
    `3. Creates ${target} with the most appropriate types, snake_case column names, and a primary key only if one is clearly unique.`,
    `4. Populates it with INSERT INTO ${target} SELECT ... FROM ${source}, casting defensively: treat '', 'NA', 'N/A', 'null' as NULL and use CASE/regex guards so bad values become NULL instead of failing.`,
    `Return only SQL, with no explanation.`,
  ].join("\n");
}

export function extractSql(output: string): string {
  const fenced = /```(?:sql)?\s*\n([\s\S]*?)```/i.exec(output);
  return (fenced?.[1] ?? output).trim();
}

export const schemaFileName = (dataset: string, table: string) => `${dataset}__${table}.sql`;
