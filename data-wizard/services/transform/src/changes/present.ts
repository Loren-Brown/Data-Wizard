/**
 * Turns stored change sets and versions into API bodies: change sets for the
 * app (never with SQL) and virtual tables for the warehouse service (with SQL
 * compiled from the current templates, so a ref always uses the current
 * version of the table it names).
 */
import { compileTable, CompileError, tableKey, type CompileTable } from "../compile/compiler.ts";
import type { MacroDefinition } from "../prompts/macro-catalog.ts";
import { virtualName, type ChangeSet, type CurrentVersion, type StoredChangeSet, type VirtualTable } from "../types.ts";

/**
 * A change set for API responses (no SQL).
 * @param changeSet - Stored change set.
 */
export function toChangeSet(changeSet: StoredChangeSet): ChangeSet {
  return {
    changeSetId: changeSet.id,
    warehouseConnectionId: changeSet.connectionId,
    target: { schema: changeSet.targetSchema, table: changeSet.targetTable, column: changeSet.targetColumn },
    issueIds: [...changeSet.issueIds],
    summary: changeSet.summary,
    status: changeSet.status,
    tables: changeSet.versions.map((version) => ({
      schema: version.schema,
      name: virtualName(version.table),
      virtualOf: version.mode === "replace" ? version.table : null,
      mode: version.mode,
      version: version.version,
      columns: version.columns,
      primaryKey: version.primaryKey,
    })),
    createdAt: changeSet.createdAt.toISOString(),
    appliedAt: changeSet.appliedAt?.toISOString() ?? null,
    rolledBackAt: changeSet.rolledBackAt?.toISOString() ?? null,
  };
}

/**
 * The compile inputs for a set of current versions, by `schema.table`.
 * @param versions - Current versions.
 */
export function compileTables(versions: readonly { schema: string; table: string; sqlTemplate: string }[]): Map<string, CompileTable> {
  return new Map(versions.map((v) => [tableKey(v.schema, v.table), { schema: v.schema, table: v.table, sqlTemplate: v.sqlTemplate }]));
}

/**
 * Builds the virtual tables served to the warehouse service. A table whose
 * template no longer compiles (it shouldn't happen) is left out and reported.
 * @param versions - Current versions (applied, plus the draft when included).
 * @param macros - Macros by name.
 * @param onSkip - Called for a table left out.
 */
export function toVirtualTables(
  versions: readonly CurrentVersion[],
  macros: ReadonlyMap<string, MacroDefinition>,
  onSkip: (error: CompileError) => void,
): VirtualTable[] {
  const virtual = compileTables(versions);
  return versions.flatMap((version) => {
    let compiledSql: string;
    try {
      // Sources were checked when the version was saved; serving doesn't call the warehouse.
      compiledSql = compileTable(tableKey(version.schema, version.table), { sources: null, virtual, macros, refStyle: "cte" });
    } catch (error) {
      if (!(error instanceof CompileError)) throw error;
      onSkip(error);
      return [];
    }
    return [
      {
        schema: version.schema,
        name: virtualName(version.table),
        virtualOf: version.mode === "replace" ? version.table : null,
        mode: version.mode,
        origin: version.changeSetStatus,
        changeSetId: version.changeSetId,
        version: version.version,
        compiledSql,
        columns: version.columns,
        primaryKey: version.primaryKey,
      },
    ];
  });
}
