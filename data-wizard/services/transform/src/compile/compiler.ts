/**
 * Compiles SELECT templates into self-contained SQL:
 * - `{{ source('schema', 'table') }}` → the quoted original table (checked
 *   against the warehouse description when one is given);
 * - `{{ ref('schema', 'table') }}` → another virtual table: a `WITH` step
 *   ("cte" style, for serving and checking) or the exported
 *   `"schema"."table_virtual"` view ("view" style, for the SQL export);
 * - `{{ macro('arg', …) }}` → the macro's SQL from `prompts/macros.yaml`.
 * Every name is quoted here, never by the model.
 */
import type { MacroDefinition } from "../prompts/macro-catalog.ts";
import { virtualName } from "../types.ts";
import { expandMacro } from "./macros.ts";
import { parsePlaceholders, renderPlaceholders, TemplateSyntaxError, type Placeholder } from "./template.ts";

/** A virtual table template, keyed by `schema.table` (base name). */
export interface CompileTable {
  schema: string;
  table: string;
  sqlTemplate: string;
}

/** What a compile can see. */
export interface CompileContext {
  /** Original tables as `schema.table`; `null` skips the check (serving stored templates). */
  sources: ReadonlySet<string> | null;
  /** Every virtual table a ref may name, by `schema.table`. */
  virtual: ReadonlyMap<string, CompileTable>;
  macros: ReadonlyMap<string, MacroDefinition>;
  /** `cte`: refs become WITH steps. `view`: refs name the exported `_virtual` views. */
  refStyle: "cte" | "view";
}

/** Raised when a template can't be compiled; names the table. */
export class CompileError extends Error {
  /**
   * @param table - `schema.table` of the template that failed.
   * @param message - What is wrong.
   */
  constructor(
    readonly table: string,
    message: string,
  ) {
    super(`${table}: ${message}`);
    this.name = "CompileError";
  }
}

/**
 * Quotes a Postgres identifier (doubles embedded `"`).
 * @param name - Schema, table, or column name.
 */
export function quoteIdentifier(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

/**
 * The key of a table: `schema.table`.
 * @param schema - Schema name.
 * @param table - Table name.
 */
export function tableKey(schema: string, table: string): string {
  return `${schema}.${table}`;
}

/**
 * The WITH-step name for a ref'd table.
 * @param schema - Schema name.
 * @param table - Base table name.
 */
function cteName(schema: string, table: string): string {
  return quoteIdentifier(`dw__${schema}__${table}`);
}

/**
 * Reads the two arguments of `source()` or `ref()`.
 * @param placeholder - The call.
 * @param table - Template being compiled, for errors.
 */
function schemaAndTable(placeholder: Placeholder, table: string): [string, string] {
  const [schema, name] = placeholder.args;
  if (placeholder.args.length !== 2 || schema === undefined || name === undefined) {
    throw new CompileError(table, `${placeholder.name}() takes 2 arguments: ('schema', 'table')`);
  }
  return [schema, name];
}

/**
 * Lists the refs a template makes, as table keys, in order of first use.
 * @param key - The template's table.
 * @param template - Template text.
 */
function refsOf(key: string, template: string): string[] {
  let placeholders: Placeholder[];
  try {
    placeholders = parsePlaceholders(template);
  } catch (error) {
    throw new CompileError(key, (error as TemplateSyntaxError).message);
  }
  const keys = placeholders.filter((p) => p.name === "ref").map((p) => tableKey(...schemaAndTable(p, key)));
  return [...new Set(keys)];
}

/**
 * Orders a table's refs (direct and indirect) so every table comes after the
 * tables it uses. The table itself is not included.
 * @param key - The table being compiled.
 * @param context - Compile context.
 * @throws {CompileError} On an unknown ref or a cycle.
 */
function dependencyOrder(key: string, context: CompileContext): string[] {
  const ordered: string[] = [];
  const done = new Set<string>();

  /**
   * Depth-first visit; `path` is the chain of tables being visited, to report cycles.
   * @param current - Table being visited.
   * @param path - Tables above it.
   */
  const visit = (current: string, path: string[]): void => {
    if (path.includes(current)) throw new CompileError(key, `ref cycle: ${[...path, current].join(" → ")}`);
    if (done.has(current)) return;
    const table = context.virtual.get(current);
    if (table === undefined) throw new CompileError(path.at(-1) ?? key, `unknown virtual table ${current}`);
    for (const ref of refsOf(current, table.sqlTemplate)) visit(ref, [...path, current]);
    done.add(current);
    if (current !== key) ordered.push(current);
  };

  visit(key, []);
  return ordered;
}

/**
 * True when SQL has a semicolon outside quoted strings and identifiers.
 * @param sql - Rendered SQL.
 */
function hasStatementSeparator(sql: string): boolean {
  const body = sql.trim().replace(/;+$/, "");
  let quote: string | null = null;
  for (const char of body) {
    if (quote !== null) {
      if (char === quote) quote = null;
    } else if (char === "'" || char === '"') {
      quote = char;
    } else if (char === ";") {
      return true;
    }
  }
  return false;
}

/**
 * Renders one template's placeholders.
 * @param key - The template's table.
 * @param template - Template text.
 * @param context - Compile context.
 */
function render(key: string, template: string, context: CompileContext): string {
  let sql: string;
  try {
    sql = renderPlaceholders(template, (placeholder) => {
      if (placeholder.name === "source") {
        const [schema, table] = schemaAndTable(placeholder, key);
        if (context.sources !== null && !context.sources.has(tableKey(schema, table))) {
          throw new CompileError(key, `unknown table ${tableKey(schema, table)} in source()`);
        }
        return `${quoteIdentifier(schema)}.${quoteIdentifier(table)}`;
      }
      if (placeholder.name === "ref") {
        const [schema, table] = schemaAndTable(placeholder, key);
        if (!context.virtual.has(tableKey(schema, table))) {
          throw new CompileError(key, `unknown virtual table ${tableKey(schema, table)} in ref()`);
        }
        return context.refStyle === "cte" ? cteName(schema, table) : `${quoteIdentifier(schema)}.${quoteIdentifier(virtualName(table))}`;
      }
      const macro = context.macros.get(placeholder.name);
      if (macro === undefined) throw new CompileError(key, `unknown macro ${placeholder.name}()`);
      try {
        return expandMacro(macro, placeholder.args);
      } catch (error) {
        throw new CompileError(key, (error as Error).message);
      }
    });
  } catch (error) {
    if (error instanceof CompileError) throw error;
    throw new CompileError(key, (error as Error).message);
  }
  const trimmed = sql.trim().replace(/;+$/, "").trim();
  if (hasStatementSeparator(trimmed)) throw new CompileError(key, "the query must be one SELECT, without semicolons");
  return trimmed;
}

/**
 * Compiles one virtual table into self-contained SQL.
 * @param key - The table, as `schema.table` (base name); must be in `context.virtual`.
 * @param context - Sources, virtual tables, macros, and the ref style.
 * @throws {CompileError} On bad syntax, unknown names, wrong arguments, a cycle, or a semicolon.
 */
export function compileTable(key: string, context: CompileContext): string {
  const table = context.virtual.get(key);
  if (table === undefined) throw new CompileError(key, "unknown virtual table");
  const main = render(key, table.sqlTemplate, context);
  if (context.refStyle === "view") {
    // Refs name exported views; still check them for cycles and unknown names.
    dependencyOrder(key, context);
    return main;
  }

  const steps = dependencyOrder(key, context).map((ref) => {
    const refTable = context.virtual.get(ref);
    if (refTable === undefined) throw new CompileError(key, `unknown virtual table ${ref}`);
    return `${cteName(refTable.schema, refTable.table)} AS (\n${render(ref, refTable.sqlTemplate, context)}\n)`;
  });
  if (steps.length === 0) return main;
  return `WITH ${steps.join(", ")}\nSELECT * FROM (\n${main}\n) AS dw_main`;
}

/**
 * Lists the tables a template refs, directly or not, as keys.
 * @param key - The table.
 * @param context - Compile context (only `virtual` is used).
 */
export function refsOfTable(key: string, context: CompileContext): string[] {
  return dependencyOrder(key, context);
}
