/** Tests for the profiling queries the Inspector is told to run (speed-up plan). */
import { describe, expect, test } from "bun:test";
import { buildAggregateQuery, buildTopValuesQuery, quoteIdentifier, quoteLiteral } from "../../../src/prompts/build-queries.ts";

const COLUMNS = ["status", 'Say "hi"', "Join Date", "select"];

describe("quoting", () => {
  test.each([
    ["status", '"status"'],
    ['Say "hi"', '"Say ""hi"""'],
    ["Join Date", '"Join Date"'],
  ])("identifier %s → %s", (name, quoted) => {
    expect(quoteIdentifier(name)).toBe(quoted);
  });

  test.each([
    ["status", "'status'"],
    ["O'Brien", "'O''Brien'"],
  ])("literal %s → %s", (value, quoted) => {
    expect(quoteLiteral(value)).toBe(quoted);
  });
});

describe("buildAggregateQuery", () => {
  const sql = buildAggregateQuery("Employee Data", "messy", COLUMNS);

  test("reads the table once, with one VALUES row per column cast to text", () => {
    expect(sql).toContain('FROM "Employee Data"."messy" AS t');
    expect(sql).toContain("CROSS JOIN LATERAL (VALUES");
    for (const column of COLUMNS) {
      expect(sql).toContain(`(${quoteLiteral(column)}, t.${quoteIdentifier(column)}::text)`);
    }
  });

  test("counts rows, nulls, blanks and distinct values per column", () => {
    expect(sql).toContain('count(*) AS "rows"');
    expect(sql).toContain("FILTER (WHERE v.val IS NULL)");
    expect(sql).toContain("FILTER (WHERE btrim(v.val) = '')");
    expect(sql).toContain('count(DISTINCT v.val) AS "distinct"');
    expect(sql).toContain("GROUP BY v.col");
  });

  test("is a single statement with no semicolon (the agent wraps it)", () => {
    expect(sql).not.toContain(";");
  });
});

describe("buildTopValuesQuery", () => {
  const sql = buildTopValuesQuery("employee", "messy", COLUMNS, { topValues: 5, valueChars: 60 });

  test("returns the top values per column as JSON, cut to the value length", () => {
    expect(sql).toContain("json_agg(");
    expect(sql).toContain("left(v.val, 60)");
    expect(sql).toContain("rank <= 5");
    expect(sql).toContain("v.val IS NOT NULL");
    expect(sql).not.toContain(";");
  });

  test("quotes every column", () => {
    expect(sql).toContain(`t.${quoteIdentifier('Say "hi"')}::text`);
    expect(sql).toContain(quoteLiteral('Say "hi"'));
  });
});
