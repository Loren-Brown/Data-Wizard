/** Tests for loading and validating prompts/catalog.yaml (prompt-folder plan). */
import { describe, expect, test } from "bun:test";
import { CATALOG, CatalogError, parseCatalog } from "../../../src/prompts/catalog.ts";
import { MISSING_VALUE_TIERS } from "../../../src/evaluation/scoring.ts";

/** One valid entry, as YAML. */
const ENTRY = `- issueId: boolean_as_text
  name: Boolean stored as text
  description: True/false values are stored as strings.
  weight: 1.0
  check: Is this a boolean stored as a string?
  attributes: [values]
`;

/**
 * Returns the message parseCatalog throws for some YAML.
 * @param yaml - Catalog text.
 */
function rejection(yaml: string): string {
  try {
    parseCatalog(yaml, "catalog.yaml");
  } catch (error) {
    expect(error).toBeInstanceOf(CatalogError);
    return (error as Error).message;
  }
  throw new Error("Expected a CatalogError");
}

describe("the committed catalog.yaml", () => {
  test("loads 15 entries with unique ids", () => {
    expect(CATALOG).toHaveLength(15);
    expect(new Set(CATALOG.map((entry) => entry.issueId)).size).toBe(15);
  });

  test("has every missing-value tier scoring relies on", () => {
    for (const tier of MISSING_VALUE_TIERS) expect(CATALOG.some((entry) => entry.issueId === tier)).toBe(true);
  });
});

describe("parseCatalog", () => {
  test("reads a valid entry; an empty attributes list is allowed", () => {
    expect(parseCatalog(ENTRY, "c")).toEqual([
      {
        issueId: "boolean_as_text",
        name: "Boolean stored as text",
        description: "True/false values are stored as strings.",
        weight: 1,
        check: "Is this a boolean stored as a string?",
        attributes: ["values"],
      },
    ]);
    expect(parseCatalog(ENTRY.replace("[values]", "[]"), "c")[0]?.attributes).toEqual([]);
  });

  test.each([
    ["a YAML syntax error", "- issueId: [unclosed", "catalog.yaml: invalid YAML"],
    ["not a list", "issueId: x", "catalog.yaml: must be a list of issues"],
    ["an empty list", "[]", "catalog.yaml: must be a list of issues"],
    ["a weight of 6", ENTRY.replace("weight: 1.0", "weight: 6"), "entry 1 (boolean_as_text): weight must be a number from 0 to 5"],
    ["a weight of -1", ENTRY.replace("weight: 1.0", "weight: -1"), "weight must be a number from 0 to 5"],
    ["a missing check", ENTRY.replace(/ {2}check: .*\n/, ""), "entry 1 (boolean_as_text): check must be non-empty text"],
    ["an empty name", ENTRY.replace("name: Boolean stored as text", 'name: ""'), "name must be non-empty text"],
    ["a bad id", ENTRY.replace("issueId: boolean_as_text", "issueId: Boolean-Text"), "issueId must be lower snake case"],
    ["a duplicate id", ENTRY + ENTRY, "entry 2 (boolean_as_text): duplicate issueId"],
    ["attributes that aren't text", ENTRY.replace("[values]", "[1, 2]"), "attributes must be a list of names"],
    ["an unknown field", ENTRY + "  colour: red\n", 'entry 1 (boolean_as_text): unknown field "colour"'],
  ])("rejects %s with a clear message", (_label, yaml, message) => {
    expect(rejection(yaml)).toContain(message);
  });
});
