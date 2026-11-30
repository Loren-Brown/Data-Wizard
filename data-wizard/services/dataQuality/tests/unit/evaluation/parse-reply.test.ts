/** Tests for reading and checking the Inspector's reply (data quality plan case 7; speed-up plan). */
import { describe, expect, test } from "bun:test";
import { parseReply } from "../../../src/evaluation/parse-reply.ts";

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
