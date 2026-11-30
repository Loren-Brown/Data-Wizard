/** Tests for the agent prompts and reply parsing (data quality plan cases 6–7). */
import { describe, expect, test } from "bun:test";
import { CATALOG } from "../../src/catalog.ts";
import { parseReply } from "../../src/parse-reply.ts";
import { buildEvaluationPrompt, buildFixPrompt } from "../../src/prompt.ts";

const COLUMNS = [
  { name: "status", type: "text", nullable: true, primaryKey: false },
  { name: "Join Date", type: "text", nullable: true, primaryKey: false },
];

describe("prompts", () => {
  test("6. the evaluation prompt lists every check and id, the columns, and the JSON format", () => {
    const prompt = buildEvaluationPrompt({ schema: "employee", table: "messy", columns: COLUMNS });
    for (const entry of CATALOG) {
      expect(prompt).toContain(entry.issueId);
      expect(prompt).toContain(entry.check);
    }
    expect(prompt).toContain('"employee"."messy"');
    expect(prompt).toContain('- "Join Date" (text)');
    expect(prompt).toContain('"columns"');
    expect(prompt).toContain('"issueId"');
  });

  test("the fix prompt quotes each error", () => {
    const prompt = buildFixPrompt(["Column \"x\" is missing from the reply."]);
    expect(prompt).toContain('- Column "x" is missing from the reply.');
    expect(prompt).toContain("complete corrected JSON");
  });
});

describe("parseReply", () => {
  const GOOD = {
    columns: [
      { column: "status", kinds: ["status"], issues: [{ issueId: "status_synonymous_values", attributes: { groups: [] } }] },
      { column: "Join Date", kinds: ["date"], issues: [] },
    ],
  };
  const expected = ["status", "Join Date"];

  test.each([
    ["plain JSON", JSON.stringify(GOOD)],
    ["a fenced json block", "Here you go:\n```json\n" + JSON.stringify(GOOD, null, 2) + "\n```\nDone."],
    ["JSON with text around it", "Result: " + JSON.stringify(GOOD) + " (end)"],
  ])("7. accepts %s", (_label, reply) => {
    const parsed = parseReply(reply, expected);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.columns.get("status")).toEqual([{ issueId: "status_synonymous_values", attributes: { groups: [] } }]);
      expect(parsed.columns.get("Join Date")).toEqual([]);
    }
  });

  test("7. a missing attributes object becomes {}", () => {
    const parsed = parseReply(JSON.stringify({ columns: [{ column: "status", issues: [{ issueId: "should_split" }] }] }), ["status"]);
    expect(parsed.ok && parsed.columns.get("status")).toEqual([{ issueId: "should_split", attributes: {} }]);
  });

  test.each([
    ["no JSON", "I could not do it.", "no JSON object"],
    ["invalid JSON", "{ columns: [ }", "invalid"],
    ["no columns array", '{"result": []}', '"columns" array'],
    ["a non-string issueId", JSON.stringify({ columns: [{ column: "status", issues: [{ issueId: 3 }] }, { column: "Join Date", issues: [] }] }), "string \"issueId\""],
    ["a column that wasn't asked for", JSON.stringify({ columns: [...GOOD.columns, { column: "salary", issues: [] }] }), "was not one of the columns"],
    ["a missing column", JSON.stringify({ columns: [GOOD.columns[0]] }), 'Column "Join Date" is missing'],
    ["issues that isn't an array", JSON.stringify({ columns: [{ column: "status", issues: {} }, { column: "Join Date", issues: [] }] }), "must be an array"],
  ])("7. rejects %s with a readable error", (_label, reply, message) => {
    const parsed = parseReply(reply, expected);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors.join(" ")).toContain(message);
  });
});
