/**
 * The SQL export: one script of `CREATE OR REPLACE VIEW` statements for the
 * applied virtual tables, in dependency order. Every view is named
 * `<table>_virtual` in the original table's schema, macros are expanded, and
 * refs point at the other exported views. Running it is up to an engineer:
 * this service never writes to a warehouse.
 */
import { compileTable, quoteIdentifier, tableKey, type CompileContext } from "../compile/compiler.ts";
import type { MacroDefinition } from "../prompts/macro-catalog.ts";
import { compileTables } from "../changes/present.ts";
import { virtualName, type CurrentVersion } from "../types.ts";
import { dependencyOrdered } from "./order.ts";

/**
 * Builds the SQL script.
 * @param versions - Current applied versions (no draft).
 * @param macros - Macros by name.
 * @param generatedAt - Timestamp for the header.
 */
export function buildSqlExport(versions: readonly CurrentVersion[], macros: ReadonlyMap<string, MacroDefinition>, generatedAt: Date): string {
  const context: CompileContext = { sources: null, virtual: compileTables(versions), macros, refStyle: "view" };
  const ordered = dependencyOrdered(versions, context);
  const schemas = [...new Set(ordered.map((version) => version.schema))].sort();

  const lines = [
    "-- Data Wizard virtual tables, exported as views.",
    `-- Generated ${generatedAt.toISOString()}. Views are created in dependency order;`,
    "-- each is named <table>_virtual next to the original table. Review before running.",
    "",
    ...schemas.map((schema) => `CREATE SCHEMA IF NOT EXISTS ${quoteIdentifier(schema)};`),
  ];
  for (const version of ordered) {
    const what = version.mode === "replace" ? `replaces ${quoteIdentifier(version.schema)}.${quoteIdentifier(version.table)}` : "new table";
    lines.push(
      "",
      `-- ${version.schema}.${virtualName(version.table)} (version ${String(version.version)}): ${what}`,
      `CREATE OR REPLACE VIEW ${quoteIdentifier(version.schema)}.${quoteIdentifier(virtualName(version.table))} AS`,
      `${compileTable(tableKey(version.schema, version.table), context)};`,
    );
  }
  return `${lines.join("\n")}\n`;
}
