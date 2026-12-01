/** Tests for reading and checking the transformer's reply (transform service plan). */
import { describe, expect, test } from "bun:test";
import { parseReply } from "../../../src/changes/parse-reply.ts";

const TABLE = { schema: "employee", name: "messy", mode: "replace" as const, sql: "SELECT 1", primaryKey: ["employee_id"] };
const GOOD = { summary: "Status values are consistent.", tables: [TABLE] };

describe("parseReply", () => {
  test.each([
    ["plain JSON", JSON.stringify(GOOD)],
    ["a fenced block", "```json\n" + JSON.stringify(GOOD) + "\n```"],
    ["JSON with text around it", "Done: " + JSON.stringify(GOOD) + " ok"],
  ])("accepts %s", (_label, text) => {
    expect(parseReply(text, 1000)).toEqual({ ok: true, reply: GOOD });
  });

  test.each([
    ["no JSON", "I can't.", "no JSON object"],
    ["no summary", JSON.stringify({ ...GOOD, summary: "" }), '"summary"'],
    ["no tables", JSON.stringify({ ...GOOD, tables: [] }), '"tables" must be a list of 1 to 10'],
    ["11 tables", JSON.stringify({ ...GOOD, tables: Array.from({ length: 11 }, (_, i) => ({ ...TABLE, name: `t${String(i)}` })) }), "1 to 10"],
    ["a name with the postfix", JSON.stringify({ ...GOOD, tables: [{ ...TABLE, name: "messy_virtual" }] }), "without the \"_virtual\" postfix"],
    ["an upper-case name", JSON.stringify({ ...GOOD, tables: [{ ...TABLE, name: "Messy" }] }), "lower_snake_case"],
    ["a 56-character name", JSON.stringify({ ...GOOD, tables: [{ ...TABLE, name: "a".repeat(56) }] }), "at most 55"],
    ["an unknown mode", JSON.stringify({ ...GOOD, tables: [{ ...TABLE, mode: "merge" }] }), '"replace" or "new"'],
    ["SQL over the limit", JSON.stringify({ ...GOOD, tables: [{ ...TABLE, sql: "x".repeat(1001) }] }), "at most 1000 characters"],
    ["a bad primaryKey", JSON.stringify({ ...GOOD, tables: [{ ...TABLE, primaryKey: "employee_id" }] }), "primaryKey"],
    ["a duplicate table", JSON.stringify({ ...GOOD, tables: [TABLE, TABLE] }), "appears more than once"],
  ])("rejects %s with a readable error", (_label, text, message) => {
    const parsed = parseReply(text, 1000);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors.join(" ")).toContain(message);
  });
});
