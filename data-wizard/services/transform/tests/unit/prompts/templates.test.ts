/** Tests for the prompt template files (transform service plan). */
import { expect, test } from "bun:test";
import { placeholdersOf, TEMPLATES } from "../../../src/prompts/templates.ts";

test.each([
  ["fix", ["targetDescription", "issues", "schema", "table", "tableColumns", "current", "sample", "otherTables", "virtualTables", "macros", "exampleReply"]],
  ["current", ["schema", "table", "sqlTemplate"]],
  ["currentNone", ["schema", "table"]],
  ["sample", ["rowCount", "columns", "rows"]],
  ["sampleEmpty", []],
  ["repair", ["errors"]],
] as const)("%s uses exactly its documented placeholders", (name, expected) => {
  expect(placeholdersOf(TEMPLATES[name]).sort()).toEqual([...expected].sort());
});

test("a final newline added by an editor is dropped", () => {
  for (const template of Object.values(TEMPLATES)) expect(template.endsWith("\n")).toBe(false);
});
