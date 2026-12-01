/**
 * Runs every macro on real Postgres (demo-warehouse), read-only, with inputs
 * that should convert and inputs that must become NULL instead of an error
 * (transform service plan).
 */
import { afterAll, describe, expect, test } from "bun:test";
import { SQL } from "bun";
import { compileTable } from "../../src/compile/compiler.ts";
import { MACROS, MACROS_BY_NAME } from "../../src/prompts/macro-catalog.ts";

const ADDRESS = process.env.TEST_WAREHOUSE_ADDRESS ?? "";
const warehouse = new SQL(ADDRESS, { max: 1 });

afterAll(() => warehouse.close());

/**
 * Compiles `SELECT <macro call> AS out FROM (VALUES (<input>)) AS t(v)` and runs it read-only.
 * @param call - The macro call template, e.g. `{{ title_case('t.v') }}`.
 * @param input - A SQL literal for t.v.
 */
async function run(call: string, input: string): Promise<unknown> {
  const sql = compileTable("t.t", {
    sources: null,
    virtual: new Map([["t.t", { schema: "t", table: "t", sqlTemplate: `SELECT ${call} AS out FROM (VALUES (${input})) AS t(v)` }]]),
    macros: MACROS_BY_NAME,
    refStyle: "cte",
  });
  return warehouse.begin("read only", async (tx) => {
    const rows = (await tx.unsafe(sql)) as { out: unknown }[];
    return rows[0]?.out;
  });
}

describe("macros on Postgres", () => {
  test.each([
    ["empty_to_null", "'  '", null],
    ["normalize_whitespace", "'  a   b  '", "a b"],
    ["title_case", "' ACTIVE '", "Active"],
    ["normalize_email", "' Ana@Example.COM '", "ana@example.com"],
    ["normalize_phone", "'+1 (555) 010-2000'", "+15550102000"],
    ["text_to_boolean", "'Yes'", true],
    ["text_to_boolean", "'FALSE'", false],
    ["text_to_boolean", "'maybe'", null],
    ["safe_numeric", "'$1,234.50'", "1234.50"],
    ["safe_numeric", "'n/a'", null],
    ["money_2dp", "'12.345'", "12.35"],
    ["parse_date_iso", "'2020-01-02 10:00'", new Date("2020-01-02T00:00:00.000Z")],
    ["parse_date_iso", "'1/2/2020'", new Date("2020-01-02T00:00:00.000Z")],
    ["parse_date_iso", "'13/45/2020'", null],
    ["parse_date_iso", "'March 5'", null],
  ])("%s(%s) is %p, never an error", async (name, input, expected) => {
    expect(await run(`{{ ${name}('t.v') }}`, input)).toEqual(expected);
  });

  test("split_list makes a trimmed array without empty items", async () => {
    expect(await run("{{ split_list('t.v', ',') }}", "'sql, python,, '")).toEqual(["sql", "python"]);
  });

  test("every macro is covered above", () => {
    const covered = new Set(["empty_to_null", "normalize_whitespace", "title_case", "normalize_email", "normalize_phone", "text_to_boolean", "safe_numeric", "money_2dp", "parse_date_iso", "split_list"]);
    expect(MACROS.filter((macro) => !covered.has(macro.name)).map((macro) => macro.name)).toEqual([]);
  });
});
