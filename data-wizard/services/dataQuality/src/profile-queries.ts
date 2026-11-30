/**
 * Builds the two profiling queries the Inspector is told to run, so it doesn't
 * explore on its own:
 *   1. the aggregate query: one row per column with rows, nulls, blanks, and
 *      distinct values;
 *   2. the top-values query: one row per column with its most common values.
 * Both read the table once: each row is unpivoted into (column, value-as-text)
 * pairs with `CROSS JOIN LATERAL (VALUES …)`. Every name is quoted here, never
 * by the model. The agent's `getData` tool wraps each query in a read-only,
 * row-limited `SELECT`, so no semicolons are used.
 */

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
 * The shared FROM clause: the table, unpivoted into `v(col, val)` with every
 * value cast to text (so json, arrays, numbers, and dates can all be counted).
 * @param schema - Schema name.
 * @param table - Table name.
 * @param columns - Columns to unpivot.
 */
function unpivotedTable(schema: string, table: string, columns: readonly string[]): string {
  const values = columns.map((column) => `(${quoteLiteral(column)}, t.${quoteIdentifier(column)}::text)`).join(",\n    ");
  return `FROM ${quoteIdentifier(schema)}.${quoteIdentifier(table)} AS t
  CROSS JOIN LATERAL (VALUES
    ${values}
  ) AS v(col, val)`;
}

/**
 * Builds query 1: rows, nulls, blanks (empty or whitespace-only text), and
 * distinct values, one row per column.
 * @param schema - Schema name.
 * @param table - Table name.
 * @param columns - Columns to profile.
 */
export function buildAggregateQuery(schema: string, table: string, columns: readonly string[]): string {
  return `SELECT v.col AS "column",
  count(*) AS "rows",
  count(*) FILTER (WHERE v.val IS NULL) AS "nulls",
  count(*) FILTER (WHERE btrim(v.val) = '') AS "blanks",
  count(DISTINCT v.val) AS "distinct"
${unpivotedTable(schema, table, columns)}
GROUP BY v.col`;
}

/**
 * Builds query 2: each column's most common non-null values with their
 * counts, as a JSON array, one row per column.
 * @param schema - Schema name.
 * @param table - Table name.
 * @param columns - Columns to profile.
 * @param options - How many values, and how long each may be.
 */
export function buildTopValuesQuery(schema: string, table: string, columns: readonly string[], options: TopValuesOptions): string {
  const top = String(options.topValues);
  const chars = String(options.valueChars);
  // Inner query: count each (column, value), and rank values within each column.
  // Outer query: keep the top ranks and gather them into one JSON array per column.
  return `SELECT ranked.col AS "column",
  json_agg(json_build_object('value', ranked.val, 'count', ranked.n) ORDER BY ranked.n DESC) AS "top"
FROM (
  SELECT v.col, left(v.val, ${chars}) AS val, count(*) AS n,
    row_number() OVER (PARTITION BY v.col ORDER BY count(*) DESC, v.val) AS rank
  ${unpivotedTable(schema, table, columns).replaceAll("\n", "\n  ")}
  WHERE v.val IS NOT NULL
  GROUP BY v.col, v.val
) AS ranked
WHERE rank <= ${top}
GROUP BY ranked.col`;
}
