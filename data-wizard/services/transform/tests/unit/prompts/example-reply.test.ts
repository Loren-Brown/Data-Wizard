/** Tests that the example reply shown to the model is itself a valid reply that compiles (transform service plan). */
import { expect, test } from "bun:test";
import { parseReply } from "../../../src/changes/parse-reply.ts";
import { compileTable, type CompileContext } from "../../../src/compile/compiler.ts";
import { EXAMPLE_REPLY } from "../../../src/prompts/build-prompt.ts";
import { MACROS_BY_NAME } from "../../../src/prompts/macro-catalog.ts";
import { buildOutputSchema } from "../../../src/prompts/output-schema.ts";

test("example-reply.json parses, matches the output schema's fields, and compiles", () => {
  const parsed = parseReply(JSON.stringify(EXAMPLE_REPLY), 20_000);
  expect(parsed.ok).toBe(true);
  const schema = buildOutputSchema().schema as { properties: { tables: { items: { required: string[] } } } };
  for (const table of EXAMPLE_REPLY.tables) expect(Object.keys(table).sort()).toEqual([...schema.properties.tables.items.required].sort());

  const context: CompileContext = {
    sources: new Set(["employee.messy"]),
    virtual: new Map(EXAMPLE_REPLY.tables.map((t) => [`${t.schema}.${t.name}`, { schema: t.schema, table: t.name, sqlTemplate: t.sql }])),
    macros: MACROS_BY_NAME,
    refStyle: "cte",
  };
  for (const table of EXAMPLE_REPLY.tables) expect(compileTable(`${table.schema}.${table.name}`, context)).not.toContain("{{");
});
