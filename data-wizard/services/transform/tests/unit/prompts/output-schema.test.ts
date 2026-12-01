/** Tests for the structured-output schema sent with each transformer session (transform service plan). */
import { expect, test } from "bun:test";
import { buildOutputSchema, OUTPUT_SCHEMA_NAME } from "../../../src/prompts/output-schema.ts";

/**
 * Checks every object in a schema is strict: all properties required, no extras.
 * @param node - Schema node.
 */
function expectStrict(node: unknown): void {
  if (typeof node !== "object" || node === null) return;
  const record = node as Record<string, unknown>;
  if (record.type === "object") {
    expect(record.additionalProperties).toBe(false);
    expect([...(record.required as string[])].sort()).toEqual(Object.keys(record.properties as object).sort());
  }
  for (const value of Object.values(record)) expectStrict(value);
}

test("the schema is named, strict, and limits mode to replace or new", () => {
  const output = buildOutputSchema();
  expect(output.name).toBe(OUTPUT_SCHEMA_NAME);
  expect(output.name).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
  expectStrict(output.schema);
  expect(JSON.stringify(output.schema)).toContain('"enum":["replace","new"]');
});
