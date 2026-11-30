/**
 * Prints exactly what the data quality service sends the agent for a built-in
 * example table (employee.messy), so prompt tweaks can be checked without
 * running anything else:
 *   bun run prompt:preview
 * Prints the evaluation message (one batch, every column), a fix message for
 * two example errors, and the structured-output schema. Uses the sample
 * settings from `.env.example` and `.env`, as the service does.
 */
import { loadConfig } from "../src/config.ts";
import { buildEvaluationPrompt, buildFixPrompt } from "../src/prompts/build-prompt.ts";
import { buildAggregateQuery, buildTopValuesQuery } from "../src/prompts/build-queries.ts";
import { buildOutputSchema } from "../src/prompts/output-schema.ts";
import { TOP_VALUES } from "../src/prompts/settings.ts";
import type { SampleRow, WarehouseColumn } from "../src/types.ts";

/** The example table's columns. */
const COLUMNS: WarehouseColumn[] = [
  { name: "employee_id", type: "integer", nullable: false, primaryKey: true },
  { name: "status", type: "text", nullable: true, primaryKey: false },
  { name: "email", type: "text", nullable: true, primaryKey: false },
  { name: "join_date", type: "text", nullable: true, primaryKey: false },
  { name: "salary", type: "numeric", nullable: true, primaryKey: false },
  { name: "remote_work", type: "text", nullable: true, primaryKey: false },
  { name: "skills", type: "text", nullable: true, primaryKey: false },
];

/** The example table's rows. */
const ROWS: SampleRow[] = [
  { employee_id: 1, status: "Active", email: "ana@example.com", join_date: "01/02/2020", salary: "52000.5", remote_work: "TRUE", skills: "sql, python" },
  { employee_id: 2, status: "active", email: "bob(at)example", join_date: "2021-03-04", salary: "61000", remote_work: "FALSE", skills: "excel" },
  { employee_id: 3, status: "ACTIVE", email: null, join_date: "March 5 2022", salary: "47000.125", remote_work: "yes", skills: "" },
  { employee_id: 4, status: "On Leave", email: "dee@example.com", join_date: null, salary: null, remote_work: "no", skills: "python; spark; sql" },
];

/**
 * Prints a section heading and its text.
 * @param title - Heading.
 * @param text - Body.
 */
function section(title: string, text: string): void {
  console.log(`=== ${title} ${"=".repeat(Math.max(3, 70 - title.length))}\n${text}\n`);
}

const limits = loadConfig(process.env).evaluation;
const names = COLUMNS.map((column) => column.name);

section(
  `Evaluation message (employee.messy, ${String(names.length)} columns, ${String(Math.min(ROWS.length, limits.sampleRows))} sample rows)`,
  buildEvaluationPrompt({
    schema: "employee",
    table: "messy",
    tableColumns: COLUMNS,
    columns: COLUMNS,
    sample: ROWS.slice(0, limits.sampleRows),
    valueChars: limits.sampleValueChars,
    queries: {
      aggregate: buildAggregateQuery("employee", "messy", names),
      topValues: buildTopValuesQuery("employee", "messy", names, { topValues: TOP_VALUES, valueChars: limits.sampleValueChars }),
    },
  }),
);
section(
  "Fix message (two example errors)",
  buildFixPrompt(['Column "skills" is missing from the reply.', '"status" appears more than once (list each column once, in "columns" or "clean").']),
);
section("Output schema (sent when the session is created)", JSON.stringify(buildOutputSchema(names), null, 2));
