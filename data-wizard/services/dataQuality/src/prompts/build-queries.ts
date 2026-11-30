/**
 * Builds the two profiling queries the Inspector is told to run, from
 * `queries/aggregate.sql` (query 1) and `queries/top-values.sql` (query 2).
 * Both read the table once: each row is unpivoted into (column, value-as-text)
 * pairs with `CROSS JOIN LATERAL (VALUES …)`. This file only quotes names and
 * builds that VALUES list; the SQL itself lives in the template files. The
 * agent's `getData` tool wraps each query in a read-only, row-limited
 * `SELECT`, so the templates must stay one statement with no semicolon.
 */
import { render } from "./templates.ts";

/** Options for {@link buildTopValuesQuery}. */
export interface TopValuesOptions {
  /** Most values per column. */
  topValues: number;
  /** Longest value returned (longer text is cut). */
  valueChars: number;
}

/**
 * Quotes a Postgres identifier (doubles embedded `"`).
 * @param name - Schema, table, or column name.
 */
export function quoteIdentifier(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

/**
 * Quotes a Postgres string literal (doubles embedded `'`).
 * @param value - Text.
 */
export function quoteLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/**
 * The `{{table}}` and `{{values}}` placeholders: the quoted table, and one
 * `('<column>', t."<column>"::text)` row per column (cast to text so json,
 * arrays, numbers, and dates can all be counted).
 * @param schema - Schema name.
 * @param table - Table name.
 * @param columns - Columns to unpivot.
 */
function tableValues(schema: string, table: string, columns: readonly string[]): { table: string; values: string } {
  return {
    table: `${quoteIdentifier(schema)}.${quoteIdentifier(table)}`,
    values: columns.map((column) => `(${quoteLiteral(column)}, t.${quoteIdentifier(column)}::text)`).join(",\n"),
  };
}

/**
 * Builds query 1: rows, nulls, blanks, and distinct values, one row per column.
 * @param schema - Schema name.
 * @param table - Table name.
 * @param columns - Columns to profile.
 * @throws {TemplateError} When the template and its values don't match.
 */
export function buildAggregateQuery(schema: string, table: string, columns: readonly string[]): string {
  return render("aggregate", tableValues(schema, table, columns));
}

/**
 * Builds query 2: each column's most common non-null values with their
 * counts, as a JSON array, one row per column.
 * @param schema - Schema name.
 * @param table - Table name.
 * @param columns - Columns to profile.
 * @param options - How many values, and how long each may be.
 * @throws {TemplateError} When the template and its values don't match.
 */
export function buildTopValuesQuery(schema: string, table: string, columns: readonly string[], options: TopValuesOptions): string {
  return render("topValues", {
    ...tableValues(schema, table, columns),
    topValues: String(options.topValues),
    valueChars: String(options.valueChars),
  });
}
