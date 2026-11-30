/** Tests for the agent prompts and reply parsing (data quality plan cases 6–7; speed-up plan). */
import { describe, expect, test } from "bun:test";
import { CATALOG } from "../../src/catalog.ts";
import { parseReply } from "../../src/parse-reply.ts";
import { buildEvaluationPrompt, buildFixPrompt, formatSample, type PromptInput } from "../../src/prompt.ts";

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

describe("parseReply", () => {
  const GOOD = {
    columns: [
      {
        column: "status",
        issues: [{ issueId: "status_synonymous_values", attributes: [{ name: "groups", value: '[["Active","active"]]' }] }],
      },
    ],
    clean: ["Join Date"],
  };
  const expected = ["status", "Join Date"];

  test.each([
    ["plain JSON", JSON.stringify(GOOD)],
    ["a fenced json block", "Here you go:\n```json\n" + JSON.stringify(GOOD, null, 2) + "\n```\nDone."],
    ["JSON with text around it", "Result: " + JSON.stringify(GOOD) + " (end)"],
  ])("7. accepts %s; attribute values are decoded from JSON text", (_label, reply) => {
    const parsed = parseReply(reply, expected);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.columns.get("status")).toEqual([{ issueId: "status_synonymous_values", attributes: { groups: [["Active", "active"]] } }]);
      expect(parsed.columns.get("Join Date")).toEqual([]);
    }
  });

  test("a value that isn't JSON stays a string; numbers decode", () => {
    const reply = {
      columns: [
        {
          column: "status",
          issues: [{ issueId: "date_nonstandard_format", attributes: [{ name: "observedFormat", value: "MM/DD/YYYY" }, { name: "rate", value: "0.25" }] }],
        },
      ],
      clean: ["Join Date"],
    };
    const parsed = parseReply(JSON.stringify(reply), expected);
    expect(parsed.ok && parsed.columns.get("status")).toEqual([
      { issueId: "date_nonstandard_format", attributes: { observedFormat: "MM/DD/YYYY", rate: 0.25 } },
    ]);
  });

  test("examples are cut to 3", () => {
    const reply = {
      columns: [{ column: "status", issues: [{ issueId: "email_invalid_format", attributes: [{ name: "examples", value: '["a","b","c","d","e"]' }] }] }],
      clean: ["Join Date"],
    };
    const parsed = parseReply(JSON.stringify(reply), expected);
    expect(parsed.ok && parsed.columns.get("status")?.[0]?.attributes).toEqual({ examples: ["a", "b", "c"] });
  });

  test("an attributes object (a model ignoring the schema) and missing attributes are accepted", () => {
    const reply = {
      columns: [{ column: "status", issues: [{ issueId: "should_split", attributes: { separator: "," } }, { issueId: "boolean_as_text" }] }],
      clean: ["Join Date"],
    };
    const parsed = parseReply(JSON.stringify(reply), expected);
    expect(parsed.ok && parsed.columns.get("status")).toEqual([
      { issueId: "should_split", attributes: { separator: "," } },
      { issueId: "boolean_as_text", attributes: {} },
    ]);
  });

  test("a column listed with no issues counts as clean; clean may be left out", () => {
    const parsed = parseReply(JSON.stringify({ columns: [{ column: "status", issues: [] }, { column: "Join Date", issues: [] }] }), expected);
    expect(parsed.ok && [...parsed.columns.entries()]).toEqual([["status", []], ["Join Date", []]]);
  });

  test.each([
    ["no JSON", "I could not do it.", "no JSON object"],
    ["invalid JSON", "{ columns: [ }", "invalid"],
    ["no columns array", '{"result": []}', '"columns" array'],
    ["clean that isn't an array of names", JSON.stringify({ columns: [], clean: "all" }), '"clean" must be an array'],
    ["a non-string issueId", JSON.stringify({ columns: [{ column: "status", issues: [{ issueId: 3 }] }], clean: ["Join Date"] }), 'string "issueId"'],
    ["a column that wasn't asked for", JSON.stringify({ ...GOOD, clean: ["Join Date", "salary"] }), "was not one of the columns"],
    ["a missing column", JSON.stringify({ columns: GOOD.columns, clean: [] }), 'Column "Join Date" is missing'],
    ["a column in both lists", JSON.stringify({ ...GOOD, clean: ["Join Date", "status"] }), '"status" appears more than once'],
    ["issues that isn't an array", JSON.stringify({ columns: [{ column: "status", issues: {} }], clean: ["Join Date"] }), "must be an array"],
    ["a bad attribute pair", JSON.stringify({ columns: [{ column: "status", issues: [{ issueId: "x", attributes: [{ value: "1" }] }] }], clean: ["Join Date"] }), "name"],
  ])("7. rejects %s with a readable error", (_label, reply, message) => {
    const parsed = parseReply(reply, expected);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors.join(" ")).toContain(message);
  });
});
