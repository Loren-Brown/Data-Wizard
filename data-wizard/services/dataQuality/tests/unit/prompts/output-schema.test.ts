/** Tests for the structured-output schema sent with each Inspector session (speed-up plan). */
import { describe, expect, test } from "bun:test";
import { CATALOG } from "../../../src/prompts/catalog.ts";
import { buildOutputSchema, OUTPUT_SCHEMA_NAME } from "../../../src/prompts/output-schema.ts";

type Schema = Record<string, unknown>;

/**
 * Reads a nested property of a schema.
 * @param schema - Schema object.
 * @param path - Property names to follow.
 */
function at(schema: Schema, ...path: string[]): Schema {
  return path.reduce<Schema>((node, key) => node[key] as Schema, schema);
}

/**
 * Checks every object in a schema is strict: all properties required, no extras.
 * @param node - Schema node.
 */
function expectStrict(node: unknown): void {
  if (typeof node !== "object" || node === null) return;
  const record = node as Schema;
  if (record.type === "object") {
    expect(record.additionalProperties).toBe(false);
    expect([...(record.required as string[])].sort()).toEqual(Object.keys(record.properties as Schema).sort());
  }
  for (const value of Object.values(record)) expectStrict(value);
}

describe("buildOutputSchema", () => {
  const output = buildOutputSchema(["status", "email"]);

  test("is named for the session", () => {
    expect(output.name).toBe(OUTPUT_SCHEMA_NAME);
    expect(output.name).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
  });

  test("column names and clean names are enums of the batch's columns", () => {
    expect(at(output.schema, "properties", "columns", "items", "properties", "column").enum).toEqual(["status", "email"]);
    expect(at(output.schema, "properties", "clean", "items").enum).toEqual(["status", "email"]);
  });

  test("issue ids are an enum of the catalog", () => {
    const issue = at(output.schema, "properties", "columns", "items", "properties", "issues", "items");
    expect(at(issue, "properties", "issueId").enum).toEqual(CATALOG.map((entry) => entry.issueId));
  });

  test("attributes are name/value string pairs", () => {
    const pair = at(output.schema, "properties", "columns", "items", "properties", "issues", "items", "properties", "attributes", "items");
    expect(at(pair, "properties", "name").type).toBe("string");
    expect(at(pair, "properties", "value").type).toBe("string");
  });

  test("every object is strict (all properties required, no extras)", () => {
    expectStrict(output.schema);
  });

  test("has no kinds", () => {
    expect(JSON.stringify(output.schema)).not.toContain("kinds");
  });
});
