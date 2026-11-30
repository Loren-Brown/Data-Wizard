/**
 * Builds the messages sent to the agent's Inspector: the evaluation request
 * (checklist, catalog ids, columns, exact JSON format) and the fix-up request
 * for a malformed reply.
 */
import { CATALOG } from "./catalog.ts";
import type { WarehouseColumn } from "./types.ts";

/** What one prompt covers. */
export interface PromptTarget {
  schema: string;
  table: string;
  columns: readonly WarehouseColumn[];
}

/** Example reply shown to the agent. */
const EXAMPLE_REPLY = {
  columns: [
    {
      column: "status",
      kinds: ["status"],
      issues: [{ issueId: "status_synonymous_values", attributes: { groups: [["Active", "active", "ACTIVE"]] } }],
    },
    { column: "employee_id", kinds: ["identifier"], issues: [] },
  ],
};

/**
 * Builds the evaluation prompt.
 * @param target - Schema, table, and the columns to check.
 */
export function buildEvaluationPrompt(target: PromptTarget): string {
  const columnLines = target.columns.map((column) => `- "${column.name}" (${column.type})`).join("\n");
  const catalogLines = CATALOG.map(
    (entry) =>
      `- ${entry.issueId}: ${entry.check} Report it when the answer shows a problem.` +
      (entry.attributes.length > 0 ? ` Attributes: ${entry.attributes.join(", ")}.` : ""),
  ).join("\n");

  return `Evaluate the data quality of these columns of table "${target.schema}"."${target.table}":
${columnLines}

For each column, decide what kind of data it holds, then answer the checks below using your
tools (getTableSchema, getData). Measure rates with SQL; prefer one aggregate query that covers
several columns. Only apply a check when it fits the column's kind (for example, the email check
only applies to an email column). The missing-value checks apply only to columns that are
likely required; report only the highest missing-value level that applies.

Checks (report issues by these ids only):
${catalogLines}

Reply with JSON only, in exactly this format (one entry per column listed above, every column
included even when it has no issues):
${JSON.stringify(EXAMPLE_REPLY, null, 2)}

"kinds" are short labels such as status, email, required, date, money, boolean, phone, list,
identifier, name, number, or text. "attributes" hold the evidence the check asks for (counts,
rates as fractions, a few example values, suggestions).`;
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
