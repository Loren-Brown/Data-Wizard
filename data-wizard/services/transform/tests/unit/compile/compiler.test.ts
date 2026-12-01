/** Tests for compiling SELECT templates into self-contained SQL (transform service plan). */
import { describe, expect, test } from "bun:test";
import { CompileError, compileTable, quoteIdentifier, tableKey, type CompileContext } from "../../../src/compile/compiler.ts";
import type { MacroDefinition } from "../../../src/prompts/macro-catalog.ts";

const MACROS: ReadonlyMap<string, MacroDefinition> = new Map([
  ["text_to_boolean", { name: "text_to_boolean", description: "", parameters: ["value"], template: "CASE lower({{ value }}) WHEN 'yes' THEN true END" }],
]);

/**
 * Builds a context.
 * @param virtual - Base-name templates by "schema.table".
 * @param refStyle - How refs compile.
 */
function context(virtual: Record<string, string> = {}, refStyle: CompileContext["refStyle"] = "cte"): CompileContext {
  return {
    sources: new Set(["employee.messy", "employee.depts", 'odd "s".Big Table']),
    virtual: new Map(Object.entries(virtual).map(([key, sqlTemplate]) => {
      const [schema = "", table = ""] = key.split(".");
      return [key, { schema, table, sqlTemplate }];
    })),
    macros: MACROS,
    refStyle,
  };
}

describe("quoting", () => {
  test("identifiers double embedded quotes; keys join schema and table", () => {
    expect(quoteIdentifier('Say "hi"')).toBe('"Say ""hi"""');
    expect(tableKey("employee", "messy")).toBe("employee.messy");
  });
});

describe("compileTable", () => {
  test("a source becomes a quoted name and a macro is expanded", () => {
    const sql = compileTable(
      "employee.messy",
      context({ "employee.messy": "SELECT {{ text_to_boolean('t.remote') }} AS remote FROM {{ source('employee', 'messy') }} t" }),
    );
    expect(sql).toBe(`SELECT CASE lower(t.remote) WHEN 'yes' THEN true END AS remote FROM "employee"."messy" t`);
  });

  test("names needing quotes are quoted by the compiler", () => {
    const ctx = context({ "employee.messy": "SELECT * FROM {{ source('odd \"s\"', 'Big Table') }}" });
    ctx.sources = new Set(['odd "s".Big Table']);
    expect(compileTable("employee.messy", ctx)).toBe('SELECT * FROM "odd ""s"""."Big Table"');
  });

  test("refs become a WITH chain in dependency order, around the main query", () => {
    const sql = compileTable(
      "employee.messy",
      context({
        "employee.messy": "SELECT m.*, d.name FROM {{ source('employee','messy') }} m JOIN {{ ref('employee','departments') }} d USING (dept_id)",
        "employee.departments": "SELECT DISTINCT dept_id, name FROM {{ ref('employee','dept_raw') }}",
        "employee.dept_raw": "SELECT * FROM {{ source('employee','depts') }}",
      }),
    );
    expect(sql).toBe(
      [
        'WITH "dw__employee__dept_raw" AS (',
        'SELECT * FROM "employee"."depts"',
        '), "dw__employee__departments" AS (',
        'SELECT DISTINCT dept_id, name FROM "dw__employee__dept_raw"',
        ")",
        "SELECT * FROM (",
        'SELECT m.*, d.name FROM "employee"."messy" m JOIN "dw__employee__departments" d USING (dept_id)',
        ") AS dw_main",
      ].join("\n"),
    );
  });

  test("a table used twice appears once in the chain", () => {
    const sql = compileTable(
      "employee.a",
      context({
        "employee.a": "SELECT * FROM {{ ref('employee','b') }} JOIN {{ ref('employee','c') }} USING (id)",
        "employee.b": "SELECT * FROM {{ ref('employee','c') }}",
        "employee.c": "SELECT 1 AS id",
      }),
    );
    expect(sql.match(/"dw__employee__c" AS/g)).toHaveLength(1);
    expect(sql.indexOf('"dw__employee__c" AS')).toBeLessThan(sql.indexOf('"dw__employee__b" AS'));
  });

  test("in view style, refs point at the exported _virtual views and there is no chain", () => {
    const sql = compileTable(
      "employee.messy",
      context({ "employee.messy": "SELECT * FROM {{ ref('employee','departments') }}", "employee.departments": "SELECT 1" }, "view"),
    );
    expect(sql).toBe('SELECT * FROM "employee"."departments_virtual"');
  });

  test("without a source list (serving), sources aren't checked", () => {
    const ctx = context({ "employee.messy": "SELECT * FROM {{ source('gone', 'table') }}" });
    ctx.sources = null;
    expect(compileTable("employee.messy", ctx)).toBe('SELECT * FROM "gone"."table"');
  });

  test.each([
    ["an unknown source", "SELECT * FROM {{ source('employee', 'nope') }}", "unknown table employee.nope"],
    ["an unknown ref", "SELECT * FROM {{ ref('employee', 'nope') }}", "unknown virtual table employee.nope"],
    ["an unknown placeholder", "SELECT {{ to_upper('a') }}", "unknown macro to_upper"],
    ["a source with one argument", "SELECT * FROM {{ source('messy') }}", "source() takes 2 arguments"],
    ["a macro with the wrong argument count", "SELECT {{ text_to_boolean('a', 'b') }}", "text_to_boolean() takes 1 argument"],
    ["bad placeholder syntax", "SELECT {{ source('a' }}", "placeholder"],
    ["a semicolon", "SELECT 1; SELECT 2", "one SELECT"],
  ])("%s is a compile error", (_label, template, message) => {
    expect(() => compileTable("employee.messy", context({ "employee.messy": template }))).toThrow(message);
  });

  test("a ref cycle is a compile error naming the cycle", () => {
    const ctx = context({
      "employee.a": "SELECT * FROM {{ ref('employee','b') }}",
      "employee.b": "SELECT * FROM {{ ref('employee','a') }}",
    });
    expect(() => compileTable("employee.a", ctx)).toThrow("employee.a → employee.b → employee.a");
  });

  test("compile errors say which table they are in", () => {
    try {
      compileTable("employee.messy", context({ "employee.messy": "SELECT * FROM {{ source('x', 'y') }}" }));
      throw new Error("Expected a CompileError");
    } catch (error) {
      expect(error).toBeInstanceOf(CompileError);
      expect((error as CompileError).table).toBe("employee.messy");
    }
  });
});
