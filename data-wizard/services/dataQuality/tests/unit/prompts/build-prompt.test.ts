/** Tests for the evaluation and fix messages built from the prompt templates (data quality plan case 6; speed-up plan). */
import { describe, expect, test } from "bun:test";
import { CATALOG } from "../../../src/prompts/catalog.ts";
import { buildEvaluationPrompt, buildFixPrompt, formatSample, type PromptInput } from "../../../src/prompts/build-prompt.ts";

const TABLE_COLUMNS = [
  { name: "status", type: "text", nullable: true, primaryKey: false },
  { name: "Join Date", type: "text", nullable: true, primaryKey: false },
  { name: "salary", type: "numeric", nullable: true, primaryKey: false },
  { name: "currency", type: "text", nullable: true, primaryKey: false },
];

const INPUT: PromptInput = {
  schema: "employee",
  table: "messy",
  tableColumns: TABLE_COLUMNS,
  columns: TABLE_COLUMNS.slice(0, 2),
  sample: [
    { status: "Active", "Join Date": "01/02/2020", salary: "100.5", currency: "USD" },
    { status: null, "Join Date": "x".repeat(100), salary: "7", currency: "EUR" },
  ],
  valueChars: 20,
  queries: { aggregate: "SELECT 'aggregate query'", topValues: "SELECT 'top values query'" },
};

describe("buildEvaluationPrompt", () => {
  const prompt = buildEvaluationPrompt(INPUT);

  test("6. lists every catalog id and check, without filler", () => {
    for (const entry of CATALOG) {
      expect(prompt).toContain(entry.issueId);
      expect(prompt).toContain(entry.check);
    }
    expect(prompt).not.toContain("Report it when the answer shows a problem");
  });

  test("gives the whole table's schema for context, and the batch's columns to check", () => {
    expect(prompt).toContain('"employee"."messy"');
    for (const column of TABLE_COLUMNS) expect(prompt).toContain(`"${column.name}" ${column.type}`);
    expect(prompt).toContain('Check only these columns: "status", "Join Date"');
  });

  test("includes the sample for the batch's columns only, with long values cut", () => {
    expect(prompt).toContain('["Active","01/02/2020"]');
    expect(prompt).toContain(`[null,"${"x".repeat(19)}…"]`);
    expect(prompt).not.toContain("USD");
  });

  test("spells out the steps and includes both queries verbatim", () => {
    expect(prompt).toContain("SELECT 'aggregate query'");
    expect(prompt).toContain("SELECT 'top values query'");
    expect(prompt).toContain("Run query 1 and query 2 together");
    expect(prompt).toContain("at most one more getData query");
    expect(prompt).toContain("Do not call getTableSchema");
  });

  test("asks for the compact reply: issues only, clean list, at most 3 examples, no kinds", () => {
    expect(prompt).toContain('"clean"');
    expect(prompt).toContain("at most 3 example values");
    expect(prompt).not.toContain("kinds");
    // The example JSON is compact (one line).
    expect(prompt).toContain('{"columns":[{"column":"status","issues":[{"issueId":"status_synonymous_values","attributes":[');
  });

  test("an empty sample says so", () => {
    expect(buildEvaluationPrompt({ ...INPUT, sample: [] })).toContain("The table has no rows in the sample.");
  });
});

describe("formatSample", () => {
  test("keeps non-text values as JSON, cut to the limit", () => {
    expect(formatSample([{ a: 5, b: { k: "v" }, c: true }], ["a", "b", "c"], 60)).toBe('[5,"{\\"k\\":\\"v\\"}",true]');
  });
});

test("the fix prompt quotes each error", () => {
  const prompt = buildFixPrompt(['Column "x" is missing from the reply.']);
  expect(prompt).toContain('- Column "x" is missing from the reply.');
  expect(prompt).toContain("complete corrected JSON");
});
