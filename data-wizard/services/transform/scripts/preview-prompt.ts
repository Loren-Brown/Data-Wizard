/**
 * Prints exactly what the transform service sends the agent for a built-in
 * example (employee.messy, column status), so prompt tweaks can be checked
 * without running anything else:
 *   bun run prompt:preview
 * Prints the fix message, a repair message for two example errors, and the
 * structured-output schema. Uses the sample settings from `.env.example` and
 * `.env`, as the service does.
 */
import { loadConfig } from "../src/config.ts";
import { buildFixPrompt, buildRepairPrompt } from "../src/prompts/build-prompt.ts";
import { MACROS } from "../src/prompts/macro-catalog.ts";
import { buildOutputSchema } from "../src/prompts/output-schema.ts";
import type { ColumnIssues, SampleRow, WarehouseDescription, WarehouseTable } from "../src/types.ts";

/** The example table. */
const TABLE: WarehouseTable = {
  name: "messy",
  kind: "table",
  columns: [
    { name: "employee_id", type: "integer", nullable: false, primaryKey: true },
    { name: "status", type: "text", nullable: true, primaryKey: false },
    { name: "email", type: "text", nullable: true, primaryKey: false },
    { name: "remote_work", type: "text", nullable: true, primaryKey: false },
    { name: "skills", type: "text", nullable: true, primaryKey: false },
  ],
};

/** The example warehouse. */
const DESCRIPTION: WarehouseDescription = {
  schemas: [{ name: "employee", tables: [TABLE, { name: "departments", kind: "table", columns: [{ name: "dept_id", type: "integer", nullable: false, primaryKey: true }] }] }],
};

/** The example rows. */
const ROWS: SampleRow[] = [
  { employee_id: 1, status: "Active", email: "ana@example.com", remote_work: "TRUE", skills: "sql, python" },
  { employee_id: 2, status: "active", email: "BOB@example.com", remote_work: "no", skills: "excel" },
  { employee_id: 3, status: "ACTIVE", email: null, remote_work: "yes", skills: "" },
];

/** The example issues. */
const ISSUES: ColumnIssues[] = [
  {
    column: "status",
    issues: [
      {
        issueId: "status_synonymous_values",
        name: "Duplicate states",
        description: "Several distinct values seem to mean the same state (for example Active, active, ACTIVE).",
        weight: 1.5,
        attributes: { groups: [["Active", "active", "ACTIVE"]] },
      },
    ],
  },
];

/**
 * Prints a section heading and its text.
 * @param title - Heading.
 * @param text - Body.
 */
function section(title: string, text: string): void {
  console.log(`=== ${title} ${"=".repeat(Math.max(3, 70 - title.length))}\n${text}\n`);
}

const limits = loadConfig(process.env).fix;

section(
  "Fix message (employee.messy, column status)",
  buildFixPrompt({
    target: { warehouseConnectionId: "00000000-0000-4000-8000-000000000000", schema: "employee", table: "messy", column: "status" },
    issues: ISSUES,
    table: TABLE,
    currentTemplate: null,
    sample: ROWS.slice(0, limits.sampleRows),
    valueChars: limits.sampleValueChars,
    description: DESCRIPTION,
    virtualTables: [],
    macros: MACROS,
  }),
);
section(
  "Repair message (two example errors)",
  buildRepairPrompt(["employee.messy: unknown table employee.nope in source()", 'employee.messy: invalid input syntax for type integer: "abc"']),
);
section("Output schema (sent when the session is created)", JSON.stringify(buildOutputSchema(), null, 2));
