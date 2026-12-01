/**
 * Builds the virtual warehouse description: the original description with the
 * transform service's virtual tables laid over it. A `replace` table swaps
 * out its original (`messy` → `messy_virtual`); a `new` table is added, with
 * its schema if the warehouse doesn't have one. Every table is marked with its
 * origin. Pure: the input is not changed.
 */
import type { Schema, Table, VirtualTable } from "../types.ts";

/**
 * Turns a virtual table into a description table. Nullability isn't known
 * for computed columns, so every column is reported nullable.
 * @param table - Virtual table from the transform service.
 */
function toTable(table: VirtualTable): Table {
  return {
    name: table.name,
    kind: "view",
    origin: table.origin === "draft" ? "draft" : "virtual",
    virtualOf: table.virtualOf,
    columns: table.columns.map((column) => ({
      name: column.name,
      type: column.type,
      nullable: true,
      primaryKey: table.primaryKey.includes(column.name),
    })),
  };
}

/**
 * Sorts by name, as the original description is sorted.
 * @param a - First item.
 * @param a.name - Its name.
 * @param b - Second item.
 * @param b.name - Its name.
 */
function byName(a: { name: string }, b: { name: string }): number {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

/**
 * Lays virtual tables over a description.
 * @param schemas - The original description (schemas sorted by name).
 * @param virtualTables - The connection's current virtual tables.
 * @returns A new description; every table has `origin` and `virtualOf`.
 */
export function overlayVirtualTables(schemas: readonly Schema[], virtualTables: readonly VirtualTable[]): Schema[] {
  const result: Schema[] = schemas.map((schema) => ({
    name: schema.name,
    tables: schema.tables.map((table) => ({ ...table, columns: [...table.columns], origin: "original", virtualOf: null })),
  }));

  for (const virtualTable of virtualTables) {
    let schema = result.find((entry) => entry.name === virtualTable.schema);
    if (schema === undefined) {
      schema = { name: virtualTable.schema, tables: [] };
      result.push(schema);
    }
    if (virtualTable.virtualOf !== null) {
      // A replace table swaps out the original of the same base name.
      schema.tables = schema.tables.filter((table) => !(table.name === virtualTable.virtualOf && table.origin === "original"));
    }
    schema.tables.push(toTable(virtualTable));
  }

  for (const schema of result) schema.tables.sort(byName);
  return result.sort(byName);
}
