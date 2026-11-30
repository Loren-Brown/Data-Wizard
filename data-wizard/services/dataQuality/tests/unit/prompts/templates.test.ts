/** Tests for the prompt template files and the placeholder filler (prompt-folder plan). */
import { describe, expect, test } from "bun:test";
import { fill, placeholdersOf, TemplateError, TEMPLATES } from "../../../src/prompts/templates.ts";

/**
 * Returns the message of the error a function throws.
 * @param run - Function expected to throw.
 */
function thrownMessage(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(TemplateError);
    return (error as Error).message;
  }
  throw new Error("Expected a TemplateError");
}

describe("fill", () => {
  test("replaces every placeholder", () => {
    expect(fill("Hello {{name}}, {{name}}! {{greeting}}", { name: "Ana", greeting: "Hi" }, "t")).toBe("Hello Ana, Ana! Hi");
  });

  test("an unknown placeholder (a typo) throws, naming it and the template", () => {
    expect(thrownMessage(() => fill("{{tableColumn}}", { tableColumns: "x" }, "evaluation.md"))).toContain(
      "evaluation.md: unknown placeholder {{tableColumn}}",
    );
  });

  test("a value the template doesn't use throws, naming it", () => {
    expect(thrownMessage(() => fill("{{a}}", { a: "1", b: "2" }, "fix.md"))).toContain('fix.md: the value "b" is not used');
  });

  test("values are inserted once and never re-scanned", () => {
    expect(fill("{{a}} {{b}}", { a: "{{b}}", b: "x" }, "t")).toBe("{{b}} x");
  });

  test("braces that aren't a placeholder are left alone", () => {
    expect(fill('{"a": {"b": 1}} {{ x }} {{a}}', { a: "ok" }, "t")).toBe('{"a": {"b": 1}} {{ x }} ok');
  });

  test("a multi-line value on an indented line keeps the indent on every line", () => {
    expect(fill("FROM t\n    {{values}}\nEND", { values: "a,\nb,\nc" }, "t")).toBe("FROM t\n    a,\n    b,\n    c\nEND");
  });

  test("a multi-line value after text is inserted as is", () => {
    expect(fill("x = {{v}}", { v: "1\n2" }, "t")).toBe("x = 1\n2");
  });
});

describe("placeholdersOf", () => {
  test("lists each placeholder once, in order", () => {
    expect(placeholdersOf("{{b}} {{a}} {{b}}")).toEqual(["b", "a"]);
  });
});

describe("the template files", () => {
  test.each([
    ["evaluation", ["schema", "table", "tableColumns", "checkColumns", "sample", "aggregateQuery", "topValuesQuery", "checks", "exampleReply"]],
    ["sample", ["rowCount", "checkColumns", "rows"]],
    ["sampleEmpty", []],
    ["fix", ["errors"]],
    ["aggregate", ["table", "values"]],
    ["topValues", ["valueChars", "table", "values", "topValues"]],
  ] as const)("%s uses exactly its documented placeholders", (name, expected) => {
    expect(placeholdersOf(TEMPLATES[name]).sort()).toEqual([...expected].sort());
  });

  test("a final newline added by an editor is dropped", () => {
    for (const template of Object.values(TEMPLATES)) expect(template.endsWith("\n")).toBe(false);
  });
});
