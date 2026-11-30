/** Tests that the example reply shown to the model is itself a valid reply (prompt-folder plan). */
import { expect, test } from "bun:test";
import { parseReply } from "../../../src/evaluation/parse-reply.ts";
import { EXAMPLE_REPLY } from "../../../src/prompts/build-prompt.ts";
import { CATALOG } from "../../../src/prompts/catalog.ts";

test("example-reply.json passes the reply parser and uses catalog ids and name/value attributes", () => {
  const columns = [...EXAMPLE_REPLY.columns.map((entry) => entry.column), ...EXAMPLE_REPLY.clean];
  const parsed = parseReply(JSON.stringify(EXAMPLE_REPLY), columns);
  expect(parsed.ok).toBe(true);
  const ids = new Set(CATALOG.map((entry) => entry.issueId));
  for (const entry of EXAMPLE_REPLY.columns) {
    for (const issue of entry.issues) {
      expect(ids.has(issue.issueId)).toBe(true);
      for (const pair of issue.attributes) expect(typeof pair.value).toBe("string");
    }
  }
});
