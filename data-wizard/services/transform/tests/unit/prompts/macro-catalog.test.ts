/** Tests for macros.yaml and its loader (transform service plan). */
import { describe, expect, test } from "bun:test";
import { expandMacro } from "../../../src/compile/macros.ts";
import { MacroCatalogError, MACROS, MACROS_BY_NAME, parseMacros } from "../../../src/prompts/macro-catalog.ts";

const ENTRY = `- name: shout
  description: Upper-cases text.
  parameters: [value]
  template: "upper({{ value }})"
`;

/**
 * Returns the message parseMacros throws.
 * @param yaml - Catalog text.
 */
function rejection(yaml: string): string {
  try {
    parseMacros(yaml, "macros.yaml");
  } catch (error) {
    expect(error).toBeInstanceOf(MacroCatalogError);
    return (error as Error).message;
  }
  throw new Error("Expected a MacroCatalogError");
}

describe("the committed macros.yaml", () => {
  test("loads the plan's macros", () => {
    const names = MACROS.map((macro) => macro.name);
    for (const name of ["normalize_whitespace", "normalize_email", "normalize_phone", "parse_date_iso", "money_2dp", "text_to_boolean", "safe_numeric", "split_list"]) {
      expect(names).toContain(name);
    }
  });

  test("each macro expands with its parameters filled, once per use", () => {
    const splitList = MACROS_BY_NAME.get("split_list");
    if (splitList === undefined) throw new Error("split_list is missing");
    const sql = expandMacro(splitList, ["t.skills", ","]);
    expect(sql).toContain("string_to_array((t.skills)::text, ',')");
    expect(sql).not.toContain("{{");
  });
});

describe("parseMacros", () => {
  test("reads a valid entry", () => {
    expect(parseMacros(ENTRY, "m")).toEqual([{ name: "shout", description: "Upper-cases text.", parameters: ["value"], template: "upper({{ value }})" }]);
  });

  test.each([
    ["a YAML syntax error", "- name: [", "invalid YAML"],
    ["not a list", "name: x", "must be a list"],
    ["a bad name", ENTRY.replace("name: shout", "name: Shout-It"), "name must be snake_case"],
    ["a reserved name", ENTRY.replace("name: shout", "name: ref"), "name can't be ref"],
    ["an unused parameter", ENTRY.replace("[value]", "[value, extra]"), "never uses {{ extra }}"],
    ["an unknown placeholder", ENTRY.replace("upper({{ value }})", "upper({{ value }}, {{ other }})"), "{{ other }}, which isn't a parameter"],
    ["a duplicate name", ENTRY + ENTRY, "duplicate name"],
    ["an unknown field", ENTRY + "  colour: red\n", 'unknown field "colour"'],
  ])("rejects %s", (_label, yaml, message) => {
    expect(rejection(yaml)).toContain(message);
  });
});

test("a macro called with the wrong number of arguments says how many it takes", () => {
  expect(() => expandMacro({ name: "shout", description: "", parameters: ["value"], template: "upper({{ value }})" }, [])).toThrow(
    "shout() takes 1 argument",
  );
});
