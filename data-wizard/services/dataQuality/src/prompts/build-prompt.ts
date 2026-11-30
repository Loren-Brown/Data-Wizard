/**
 * Builds the messages sent to the agent's Inspector from the template files
 * in this folder:
 * - the evaluation message (`evaluation.md`, with `sample.md` or
 *   `sample-empty.md`, the catalog checks, and `example-reply.json`);
 * - the fix message for a malformed reply (`fix.md`).
 * This file only turns data into placeholder values; the wording lives in
 * the template files. See `README.md` for every placeholder.
 */
import exampleReplyJson from "./example-reply.json";
import { CATALOG } from "./catalog.ts";
import { render } from "./templates.ts";
import type { SampleRow, WarehouseColumn } from "../types.ts";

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
  /** The profiling queries for the batch (see `build-queries.ts`). */
  queries: { aggregate: string; topValues: string };
}

/** The example reply's shape (`example-reply.json`). */
export interface ExampleReply {
  columns: { column: string; issues: { issueId: string; attributes: { name: string; value: string }[] }[] }[];
  clean: string[];
}

/** The example reply shown to the agent (from `example-reply.json`). */
export const EXAMPLE_REPLY: ExampleReply = exampleReplyJson;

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
 * Describes a column for `{{tableColumns}}`, e.g. `- "id" integer, primary key, not null`.
 * @param column - Column.
 */
function columnLine(column: WarehouseColumn): string {
  const flags = [column.primaryKey ? "primary key" : null, column.nullable ? null : "not null"].filter((flag) => flag !== null);
  return `- "${column.name}" ${column.type}${flags.length > 0 ? `, ${flags.join(", ")}` : ""}`;
}

/**
 * Describes a catalog entry for `{{checks}}`, e.g. `- boolean_as_text: Is this …? Attributes: values.`
 * @param entry - Catalog entry.
 * @param entry.issueId - Issue id.
 * @param entry.check - The check's question.
 * @param entry.attributes - Attributes to return.
 */
function checkLine(entry: { issueId: string; check: string; attributes: readonly string[] }): string {
  const attributes = entry.attributes.length > 0 ? ` Attributes: ${entry.attributes.join(", ")}.` : "";
  return `- ${entry.issueId}: ${entry.check}${attributes}`;
}

/**
 * Builds the evaluation prompt for one batch.
 * @param input - Table, columns, sample, and queries.
 * @throws {TemplateError} When a template and its values don't match.
 */
export function buildEvaluationPrompt(input: PromptInput): string {
  const names = input.columns.map((column) => column.name);
  const checkColumns = names.map((name) => `"${name}"`).join(", ");
  const sample =
    input.sample.length === 0
      ? render("sampleEmpty", {})
      : render("sample", {
          rowCount: String(input.sample.length),
          checkColumns,
          rows: formatSample(input.sample, names, input.valueChars),
        });

  return render("evaluation", {
    schema: input.schema,
    table: input.table,
    tableColumns: input.tableColumns.map(columnLine).join("\n"),
    checkColumns,
    sample,
    aggregateQuery: input.queries.aggregate,
    topValuesQuery: input.queries.topValues,
    checks: CATALOG.map(checkLine).join("\n"),
    // Sent compact (one line), however the file is formatted.
    exampleReply: JSON.stringify(EXAMPLE_REPLY),
  });
}

/**
 * Builds the message asking the agent to fix a malformed reply.
 * @param errors - What was wrong with the previous reply (from `parse-reply.ts`).
 * @throws {TemplateError} When the template and its values don't match.
 */
export function buildFixPrompt(errors: readonly string[]): string {
  return render("fix", { errors: errors.map((error) => `- ${error}`).join("\n") });
}
