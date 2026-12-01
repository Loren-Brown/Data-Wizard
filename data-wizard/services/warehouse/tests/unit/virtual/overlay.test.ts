/** Tests for overlaying virtual tables on a warehouse description (transform service plan). */
import { describe, expect, test } from "bun:test";
import type { Schema, VirtualTable } from "../../../src/types.ts";
import { overlayVirtualTables } from "../../../src/virtual/overlay.ts";

const SCHEMAS: Schema[] = [
  {
    name: "employee",
    tables: [
      { name: "messy", kind: "table", columns: [{ name: "status", type: "text", nullable: true, primaryKey: false }] },
      { name: "zones", kind: "table", columns: [] },
    ],
  },
  { name: "movie", tables: [{ name: "movies", kind: "table", columns: [] }] },
];

/**
 * Builds a virtual table.
 * @param overrides - Fields to change.
 */
function virtual(overrides: Partial<VirtualTable>): VirtualTable {
  return {
    schema: "employee",
    name: "messy_virtual",
    virtualOf: "messy",
    mode: "replace",
    origin: "applied",
    changeSetId: "00000000-0000-4000-8000-00000000c5e1",
    version: 1,
    compiledSql: "SELECT 1",
    columns: [
      { name: "employee_id", type: "integer" },
      { name: "status", type: "text" },
    ],
    primaryKey: ["employee_id"],
    ...overrides,
  };
}

describe("overlayVirtualTables", () => {
  test("with no virtual tables, every table is marked original", () => {
    const result = overlayVirtualTables(SCHEMAS, []);
    expect(result[0]?.tables.map((t) => [t.name, t.origin, t.virtualOf])).toEqual([
      ["messy", "original", null],
      ["zones", "original", null],
    ]);
  });

  test("a replace table swaps out its original, with virtual columns and the declared key", () => {
    const tables = overlayVirtualTables(SCHEMAS, [virtual({})])[0]?.tables ?? [];
    expect(tables.map((t) => t.name)).toEqual(["messy_virtual", "zones"]);
    expect(tables[0]).toEqual({
      name: "messy_virtual",
      kind: "view",
      origin: "virtual",
      virtualOf: "messy",
      columns: [
        { name: "employee_id", type: "integer", nullable: true, primaryKey: true },
        { name: "status", type: "text", nullable: true, primaryKey: false },
      ],
    });
  });

  test("a new table is added, sorted by name; a draft is marked draft", () => {
    const tables =
      overlayVirtualTables(SCHEMAS, [virtual({ name: "employee_skills_virtual", virtualOf: null, mode: "new", origin: "draft" })])[0]
        ?.tables ?? [];
    expect(tables.map((t) => [t.name, t.origin, t.virtualOf])).toEqual([
      ["employee_skills_virtual", "draft", null],
      ["messy", "original", null],
      ["zones", "original", null],
    ]);
  });

  test("a new table in a schema the warehouse doesn't have creates the schema, sorted", () => {
    const result = overlayVirtualTables(SCHEMAS, [virtual({ schema: "clean", name: "people_virtual", virtualOf: null, mode: "new" })]);
    expect(result.map((schema) => schema.name)).toEqual(["clean", "employee", "movie"]);
  });

  test("the input description is not changed", () => {
    const before = structuredClone(SCHEMAS);
    overlayVirtualTables(SCHEMAS, [virtual({})]);
    expect(SCHEMAS).toEqual(before);
  });
});
