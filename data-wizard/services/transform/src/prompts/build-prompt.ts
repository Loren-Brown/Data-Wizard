/**
 * Builds the messages sent to the agent's transformer from the template files
 * in this folder:
 * - the fix message (`fix.md`, with `current.md` or `current-none.md`,
 *   `sample.md` or `sample-empty.md`, the macro list, and `example-reply.json`);
 * - the repair message for a reply that failed to parse, compile, or check (`repair.md`).
 * This file only turns data into placeholder values; the wording lives in the
 * template files. See `README.md` for every placeholder.
 */
import exampleReplyJson from "./example-reply.json";
import type { MacroDefinition } from "./macro-catalog.ts";
import { MAX_EVIDENCE_CHARS } from "./settings.ts";
import { render } from "./templates.ts";
import {
  virtualName,
  type ColumnIssues,
  type CurrentVersion,
  type FixTarget,
  type SampleRow,
  type WarehouseColumn,
  type WarehouseDescription,
  type WarehouseTable,
} from "../types.ts";

/** What one fix prompt covers. */
export interface FixPromptInput {
  target: FixTarget;
  /** Active data quality issues of the target's columns. */
  issues: readonly ColumnIssues[];
  /** The original target table. */
  table: WarehouseTable;
  /** The target's current virtual template, or `null` when it has none. */
  currentTemplate: string | null;
  /** Sample rows of the original table. */
  sample: readonly SampleRow[];
  /** Longest sample value shown (longer text is cut with `…`). */
  valueChars: number;
  /** The original warehouse, for the other tables a fix may read. */
  description: WarehouseDescription;
  /** Current (applied) virtual tables a fix may ref. */
  virtualTables: readonly CurrentVersion[];
  macros: readonly MacroDefinition[];
}

/** The example reply's shape (`example-reply.json`). */
export interface ExampleReply {
  summary: string;
  tables: { schema: string; name: string; mode: string; sql: string; primaryKey: string[] }[];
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
 * Lists columns compactly: `name type, name type`.
 * @param columns - Columns with a name and type.
 */
function compactColumns(columns: readonly { name: string; type: string }[]): string {
  return columns.map((column) => `${column.name} ${column.type}`).join(", ");
}

/**
 * The `{{issues}}` lines: one per issue, with its evidence.
 * @param issues - Issues by column.
 */
function issueLines(issues: readonly ColumnIssues[]): string {
  return issues
    .flatMap(({ column, issues: list }) =>
      list.map((issue) => {
        const evidence = Object.keys(issue.attributes).length > 0 ? ` Evidence: ${cut(JSON.stringify(issue.attributes), MAX_EVIDENCE_CHARS)}` : "";
        return `- "${column}": ${issue.issueId} (${issue.name}). ${issue.description}${evidence}`;
      }),
    )
    .join("\n");
}

/**
 * The `{{otherTables}}` lines: the target schema's other tables with their
 * columns, then other schemas' tables by name.
 * @param input - Prompt input.
 */
function otherTableLines(input: FixPromptInput): string {
  const lines: string[] = [];
  for (const schema of input.description.schemas) {
    for (const table of schema.tables) {
      if (schema.name === input.target.schema && table.name === input.target.table) continue;
      lines.push(
        schema.name === input.target.schema
          ? `- "${schema.name}"."${table.name}": ${compactColumns(table.columns)}`
          : `- "${schema.name}"."${table.name}"`,
      );
    }
  }
  return lines.length > 0 ? lines.join("\n") : "(none)";
}

/**
 * The `{{virtualTables}}` lines: current virtual tables other than the target.
 * @param input - Prompt input.
 */
function virtualTableLines(input: FixPromptInput): string {
  const lines = input.virtualTables
    .filter((table) => !(table.schema === input.target.schema && table.table === input.target.table))
    .map((table) => `- ref('${table.schema}', '${table.table}') (served as "${table.schema}"."${virtualName(table.table)}"): ${compactColumns(table.columns)}`);
  return lines.length > 0 ? lines.join("\n") : "(none yet)";
}

/**
 * Builds the fix prompt.
 * @param input - Target, issues, table, current version, sample, other tables, macros.
 * @throws {TemplateError} When a template and its values don't match.
 */
export function buildFixPrompt(input: FixPromptInput): string {
  const { schema, table } = input.target;
  const names = input.table.columns.map((column) => column.name);
  const sample =
    input.sample.length === 0
      ? render("sampleEmpty", {})
      : render("sample", {
          rowCount: String(input.sample.length),
          columns: names.map((name) => `"${name}"`).join(", "),
          rows: formatSample(input.sample, names, input.valueChars),
        });
  const current =
    input.currentTemplate === null
      ? render("currentNone", { schema, table })
      : render("current", { schema, table, sqlTemplate: input.currentTemplate });

  return render("fix", {
    targetDescription: input.target.column === undefined ? `table "${schema}"."${table}"` : `column "${input.target.column}" of table "${schema}"."${table}"`,
    issues: issueLines(input.issues),
    schema,
    table,
    tableColumns: input.table.columns.map(columnLine).join("\n"),
    current,
    sample,
    otherTables: otherTableLines(input),
    virtualTables: virtualTableLines(input),
    macros: input.macros.map((macro) => `   - ${macro.name}(${macro.parameters.join(", ")}): ${macro.description}`).join("\n"),
    // Sent compact (one line), however the file is formatted.
    exampleReply: JSON.stringify(EXAMPLE_REPLY),
  });
}

/**
 * Builds the message asking the agent to fix a reply that failed to parse, compile, or check.
 * @param errors - What was wrong.
 * @throws {TemplateError} When the template and its values don't match.
 */
export function buildRepairPrompt(errors: readonly string[]): string {
  return render("repair", { errors: errors.map((error) => `- ${error}`).join("\n") });
}
