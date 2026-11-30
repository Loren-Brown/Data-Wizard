/**
 * The agent's warehouse tools as plain functions: no MCP or SDK types, so the
 * same code can back the internal MCP server now and an external MCP
 * interface later. Each call is bound to one session's warehouse; the model
 * never chooses the connection.
 *
 * Tools never throw for expected problems (unknown table, SQL error,
 * warehouse service down): they return text the model can read and act on.
 */
import { HttpError } from "../http.ts";
import { QueryError, type SqlRunner } from "../sql-runner.ts";
import type { WarehouseDescription } from "../types.ts";

/** What a session's tools need. */
export interface ToolContext {
  /** Warehouse Postgres URI for `getData`. */
  address: string;
  /** Loads (and caches) the warehouse description for `getTableSchema`. */
  loadDescription: () => Promise<WarehouseDescription>;
  sql: SqlRunner;
  /** Most characters returned to the model. */
  maxChars: number;
}

/**
 * Cuts text to a maximum length, saying so when it does.
 * @param text - Tool output.
 * @param maxChars - Character limit.
 */
export function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const note = `\n… [output truncated to ${String(maxChars)} characters]`;
  return text.slice(0, Math.max(0, maxChars - note.length)) + note;
}

/**
 * JSON.stringify replacer for values Postgres returns that JSON can't hold.
 * @param _key - Property name (unused).
 * @param value - Property value.
 */
function jsonSafe(_key: string, value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Uint8Array) return `\\x${Buffer.from(value).toString("hex")}`;
  return value;
}

/**
 * Returns the columns of one table or view.
 * @param context - Session tool context.
 * @param args - Schema and table names, matched exactly (case-sensitive).
 * @param args.schema - Schema name.
 * @param args.table - Table name.
 */
export async function getTableSchema(context: ToolContext, args: { schema: string; table: string }): Promise<string> {
  let description: WarehouseDescription;
  try {
    description = await context.loadDescription();
  } catch (error) {
    const reason = error instanceof HttpError ? error.message : "the warehouse service failed";
    return `Could not read the warehouse schema: ${reason}`;
  }
  const schema = description.schemas.find((candidate) => candidate.name === args.schema);
  const table = schema?.tables.find((candidate) => candidate.name === args.table);
  if (!schema || !table) {
    const known = description.schemas.flatMap((s) => s.tables.map((t) => `${s.name}.${t.name}`));
    return truncate(
      `Table not found: ${args.schema}.${args.table}. Tables in this warehouse: ${known.join(", ") || "(none)"}`,
      context.maxChars,
    );
  }
  const body = { schema: schema.name, table: table.name, kind: table.kind, columns: table.columns };
  return truncate(JSON.stringify(body, null, 2), context.maxChars);
}

/**
 * Runs one read-only SQL query and returns the rows as JSON.
 * @param context - Session tool context.
 * @param args - The query.
 * @param args.sql - SQL text (one SELECT, VALUES, or TABLE query).
 */
export async function getData(context: ToolContext, args: { sql: string }): Promise<string> {
  try {
    const result = await context.sql.query(context.address, args.sql);
    const body = {
      columns: result.columns,
      rowCount: result.rows.length,
      truncated: result.truncated,
      rows: result.rows,
    };
    return truncate(JSON.stringify(body, jsonSafe), context.maxChars);
  } catch (error) {
    if (error instanceof QueryError) return error.message;
    return "Query failed: the warehouse returned an error";
  }
}
