/**
 * Extracts and validates the transformer's JSON reply:
 *   {"summary": "…", "tables": [{"schema", "name", "mode", "sql", "primaryKey"}]}
 * Structured output normally enforces the shape; this parser checks what the
 * schema can't (names, sizes, duplicates) and is the fallback for models that
 * ignore it. It accepts plain JSON, a fenced ```json block, or JSON with text
 * around it. Errors are readable: they are sent back to the agent.
 */
import { MAX_BASE_NAME_CHARS, MAX_SUMMARY_CHARS, MAX_TABLES_PER_FIX } from "../prompts/settings.ts";
import { VIRTUAL_SUFFIX, type TableMode } from "../types.ts";

/** One table of a reply. */
export interface ReplyTable {
  schema: string;
  /** Base name (no postfix). */
  name: string;
  mode: TableMode;
  sql: string;
  primaryKey: string[];
}

/** A parsed reply. */
export interface Reply {
  summary: string;
  tables: ReplyTable[];
}

/** Result of {@link parseReply}. */
export type ParsedReply = { ok: true; reply: Reply } | { ok: false; errors: string[] };

const NAME_PATTERN = /^[a-z_][a-z0-9_]*$/;

/**
 * Finds the JSON text in a reply.
 * @param text - The agent's final text.
 */
function extractJson(text: string): string | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fenced?.[1] !== undefined) return fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  return start >= 0 && end > start ? text.slice(start, end + 1) : null;
}

/**
 * True for a plain object.
 * @param value - Any value.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validates one table entry.
 * @param entry - Raw entry.
 * @param where - Location for messages.
 * @param maxSqlChars - Longest SQL allowed.
 * @param errors - Collects errors.
 */
function readTable(entry: unknown, where: string, maxSqlChars: number, errors: string[]): ReplyTable | null {
  if (!isRecord(entry)) {
    errors.push(`${where} must be an object.`);
    return null;
  }
  const { schema, name, mode, sql, primaryKey } = entry;
  const before = errors.length;
  if (typeof schema !== "string" || schema.trim() === "") errors.push(`${where}.schema must be a schema name.`);
  if (typeof name !== "string" || !NAME_PATTERN.test(name) || name.length > MAX_BASE_NAME_CHARS || name.endsWith(VIRTUAL_SUFFIX)) {
    errors.push(
      `${where}.name must be a lower_snake_case table name of at most ${String(MAX_BASE_NAME_CHARS)} characters, without the "${VIRTUAL_SUFFIX}" postfix (it is added for you).`,
    );
  }
  if (mode !== "replace" && mode !== "new") errors.push(`${where}.mode must be "replace" or "new".`);
  if (typeof sql !== "string" || sql.trim() === "") errors.push(`${where}.sql must be a SELECT.`);
  else if (sql.length > maxSqlChars) errors.push(`${where}.sql must be at most ${String(maxSqlChars)} characters.`);
  if (!Array.isArray(primaryKey) || !primaryKey.every((column) => typeof column === "string")) {
    errors.push(`${where}.primaryKey must be a list of column names ([] for none).`);
  }
  if (errors.length > before) return null;
  return { schema: schema as string, name: name as string, mode: mode as TableMode, sql: sql as string, primaryKey: primaryKey as string[] };
}

/**
 * Parses and validates a reply.
 * @param text - The agent's final text.
 * @param maxSqlChars - Longest SQL template allowed per table.
 */
export function parseReply(text: string, maxSqlChars: number): ParsedReply {
  const json = extractJson(text);
  if (json === null) return { ok: false, errors: ["The reply contains no JSON object."] };
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch (error) {
    return { ok: false, errors: [`The JSON is invalid: ${(error as Error).message}`] };
  }
  if (!isRecord(value)) return { ok: false, errors: ["The JSON must be an object with \"summary\" and \"tables\"."] };

  const errors: string[] = [];
  const summary = value.summary;
  if (typeof summary !== "string" || summary.trim() === "") errors.push('"summary" must be one or two plain sentences.');
  else if (summary.length > MAX_SUMMARY_CHARS) errors.push(`"summary" must be at most ${String(MAX_SUMMARY_CHARS)} characters.`);
  const rawTables = value.tables;
  if (!Array.isArray(rawTables) || rawTables.length === 0 || rawTables.length > MAX_TABLES_PER_FIX) {
    errors.push(`"tables" must be a list of 1 to ${String(MAX_TABLES_PER_FIX)} tables.`);
    return { ok: false, errors };
  }
  const tables: ReplyTable[] = [];
  const seen = new Set<string>();
  for (const [index, entry] of rawTables.entries()) {
    const table = readTable(entry, `tables[${String(index)}]`, maxSqlChars, errors);
    if (table === null) continue;
    const key = `${table.schema}.${table.name}`;
    if (seen.has(key)) errors.push(`"${key}" appears more than once.`);
    seen.add(key);
    tables.push(table);
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, reply: { summary: (summary as string).trim(), tables } };
}
