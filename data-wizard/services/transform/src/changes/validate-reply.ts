/**
 * Checks a parsed reply against the warehouse and the current virtual state,
 * and compiles it:
 * - the fixed table is returned with mode `replace`;
 * - a `replace` table names an original table; a `new` table doesn't, and
 *   its `_virtual` name doesn't collide with an original table;
 * - every table compiles (sources exist, refs are known, macros are called right, no cycles).
 * Errors are readable: they are sent back to the agent.
 */
import { compileTable, CompileError, refsOfTable, tableKey, type CompileContext } from "../compile/compiler.ts";
import type { MacroDefinition } from "../prompts/macro-catalog.ts";
import { virtualName, type CurrentVersion, type FixTarget, type WarehouseDescription } from "../types.ts";
import { compileTables } from "./present.ts";
import type { Reply } from "./parse-reply.ts";

/** One compiled table to check: a reply table, or a current table that uses one. */
export interface CompiledTable {
  key: string;
  compiledSql: string;
  /** True for a current virtual table that refs a changed table (not part of the reply). */
  dependent: boolean;
}

/** Result of {@link validateReply}. */
export type ValidatedReply = { ok: true; tables: CompiledTable[] } | { ok: false; errors: string[] };

/**
 * Validates and compiles a reply.
 * @param reply - Parsed reply.
 * @param target - What was asked to be fixed.
 * @param description - The original warehouse.
 * @param current - Current applied virtual versions.
 * @param macros - Macros by name.
 */
export function validateReply(
  reply: Reply,
  target: FixTarget,
  description: WarehouseDescription,
  current: readonly CurrentVersion[],
  macros: ReadonlyMap<string, MacroDefinition>,
): ValidatedReply {
  const errors: string[] = [];
  const originals = new Set(description.schemas.flatMap((schema) => schema.tables.map((table) => tableKey(schema.name, table.name))));

  if (!reply.tables.some((table) => table.schema === target.schema && table.name === target.table && table.mode === "replace")) {
    errors.push(`Return "${target.schema}"."${target.table}" with mode "replace" (name "${target.table}", without the postfix).`);
  }
  for (const table of reply.tables) {
    const key = tableKey(table.schema, table.name);
    if (table.mode === "replace" && !originals.has(key)) {
      errors.push(`${key}: mode "replace" needs an existing original table; use mode "new" for a new table.`);
    }
    if (table.mode === "new" && originals.has(key)) {
      errors.push(`${key}: is an original table; use mode "replace" to change it, or choose a new name.`);
    }
    if (originals.has(tableKey(table.schema, virtualName(table.name)))) {
      errors.push(`${key}: its virtual name "${virtualName(table.name)}" is already an original table; choose another name.`);
    }
  }
  if (errors.length > 0) return { ok: false, errors };

  // The reply's tables replace the current versions of the same names.
  const virtual = compileTables(current);
  for (const table of reply.tables) virtual.set(tableKey(table.schema, table.name), { schema: table.schema, table: table.name, sqlTemplate: table.sql });
  const context: CompileContext = { sources: originals, virtual, macros, refStyle: "cte" };

  const changed = new Set(reply.tables.map((table) => tableKey(table.schema, table.name)));
  const compiled: CompiledTable[] = [];
  for (const key of changed) {
    try {
      compiled.push({ key, compiledSql: compileTable(key, context), dependent: false });
    } catch (error) {
      if (!(error instanceof CompileError)) throw error;
      errors.push(error.message);
    }
  }
  // Current tables that use a changed table must still work with the change.
  for (const version of current) {
    const key = tableKey(version.schema, version.table);
    if (changed.has(key)) continue;
    try {
      if (!refsOfTable(key, context).some((ref) => changed.has(ref))) continue;
      compiled.push({ key, compiledSql: compileTable(key, { ...context, sources: null }), dependent: true });
    } catch (error) {
      if (!(error instanceof CompileError)) throw error;
      errors.push(`${error.message} (this virtual table uses a table you changed)`);
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, tables: compiled };
}
