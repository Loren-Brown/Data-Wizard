/**
 * Builds the messages sent to the agent's Inspector: the evaluation request
 * and the fix-up request for a malformed reply.
 *
 * The evaluation request carries everything the Inspector needs up front, so
 * it doesn't explore: the whole table's schema, the batch's columns, a data
 * sample, two ready-made profiling queries, the steps to follow, the catalog
 * ids, and the compact reply format (enforced by structured output).
 */
import { CATALOG } from "./catalog.ts";
import type { SampleRow, WarehouseColumn } from "./types.ts";

/** What one evaluation prompt covers. */
export interface PromptInput {
  schema: string;
  table: string;
  /** Every column of the table (context for table-level checks such as a currency column). */
  tableColumns: readonly WarehouseColumn[];
  /** The batch's columns: the only ones to check. */
  columns: readonly WarehouseColumn[];
  /** Sample rows (the whole table's; only the batch's columns are shown). */
  sample: readonly SampleRow[];
  /** Longest sample value shown (longer text is cut with `…`). */
  valueChars: number;
  /** The profiling queries for the batch (see `profile-queries.ts`). */
  queries: { aggregate: string; topValues: string };
}

/** Example reply shown to the agent (compact, one line). */
const EXAMPLE_REPLY = {
  columns: [
    {
      column: "status",
      issues: [
        {
          issueId: "status_synonymous_values",
          attributes: [{ name: "groups", value: JSON.stringify([["Active", "active", "ACTIVE"]]) }],
        },
      ],
    },
  ],
  clean: ["employee_id"],
};

/**
 * Cuts text to a length, ending with `…` when cut.
 * @param text - Text.
 * @param max - Longest result.
 */
function cut(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Formats one sample value: strings are cut, numbers, booleans and null are
 * kept, anything else becomes (cut) JSON text.
 * @param value - Value from a sample row.
 * @param valueChars - Longest text kept.
 */
function sampleValue(value: unknown, valueChars: number): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") return cut(value, valueChars);
  return cut(JSON.stringify(value), valueChars);
}

/**
 * Formats sample rows as one JSON array per line, in the given column order.
 * @param rows - Sample rows.
 * @param columns - Column names to include.
 * @param valueChars - Longest text kept per value.
 */
export function formatSample(rows: readonly SampleRow[], columns: readonly string[], valueChars: number): string {
  return rows.map((row) => JSON.stringify(columns.map((column) => sampleValue(row[column], valueChars)))).join("\n");
}

/**
 * Describes a column for the schema list, e.g. `- "id" integer, primary key, not null`.
 * @param column - Column.
 */
function columnLine(column: WarehouseColumn): string {
  const flags = [column.primaryKey ? "primary key" : null, column.nullable ? null : "not null"].filter((flag) => flag !== null);
  return `- "${column.name}" ${column.type}${flags.length > 0 ? `, ${flags.join(", ")}` : ""}`;
}

/**
 * Builds the evaluation prompt for one batch.
 * @param input - Table, columns, sample, and queries.
 */
export function buildEvaluationPrompt(input: PromptInput): string {
  const names = input.columns.map((column) => column.name);
  const quotedNames = names.map((name) => `"${name}"`).join(", ");
  const sample =
    input.sample.length === 0
      ? "The table has no rows in the sample."
      : `Sample (first ${String(input.sample.length)} rows; values in the order ${quotedNames}):\n${formatSample(input.sample, names, input.valueChars)}`;
  const catalogLines = CATALOG.map(
    (entry) => `- ${entry.issueId}: ${entry.check}${entry.attributes.length > 0 ? ` Attributes: ${entry.attributes.join(", ")}.` : ""}`,
  ).join("\n");

  return `Evaluate the data quality of table "${input.schema}"."${input.table}".

Table columns (context; some checks need other columns, such as a currency column):
${input.tableColumns.map(columnLine).join("\n")}

Check only these columns: ${quotedNames}

${sample}

Steps:
1. Run query 1 and query 2 together, in one turn, with getData (call both tools at once).
2. Only if the sample and those results can't decide a check, run at most one more getData query (for example, a count of values failing a pattern).
3. Answer. Do not call getTableSchema: the schema is above.

Query 1 (rows, nulls, blanks, distinct values per column):
${input.queries.aggregate}

Query 2 (most common values per column, with counts):
${input.queries.topValues}

Checks. First decide what kind of data each column holds, then apply a check only when it fits (the email check only applies to an email column). Missing-value checks apply only to columns that are likely required; report only the highest missing-value level. Report issues by these ids only:
${catalogLines}

Reply with JSON only. Put columns with issues in "columns" and every other checked column in "clean". Attributes are name/value pairs; each value is JSON text (rates as fractions, at most 3 example values). Example:
${JSON.stringify(EXAMPLE_REPLY)}`;
}

/**
 * Builds the message asking the agent to fix a malformed reply.
 * @param errors - What was wrong with the previous reply.
 */
export function buildFixPrompt(errors: readonly string[]): string {
  return `Your reply could not be used:
${errors.map((error) => `- ${error}`).join("\n")}

Reply again with the complete corrected JSON only, in the format requested earlier.`;
}
