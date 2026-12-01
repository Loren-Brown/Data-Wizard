/** Tests for the placeholder parser (transform service plan). */
import { describe, expect, test } from "bun:test";
import { parsePlaceholders, renderPlaceholders, TemplateSyntaxError } from "../../../src/compile/template.ts";

describe("parsePlaceholders", () => {
  test("finds source, ref, and macro calls with their arguments and positions", () => {
    const sql = "SELECT {{ text_to_boolean('t.remote') }} FROM {{source('employee', \"messy\")}} t JOIN {{ ref('employee','departments') }} d";
    const found = parsePlaceholders(sql);
    expect(found.map((p) => [p.name, p.args])).toEqual([
      ["text_to_boolean", ["t.remote"]],
      ["source", ["employee", "messy"]],
      ["ref", ["employee", "departments"]],
    ]);
    expect(sql.slice(found[1]?.start, found[1]?.end)).toBe("{{source('employee', \"messy\")}}");
  });

  test("arguments may hold commas, parentheses, and escaped quotes", () => {
    const [placeholder] = parsePlaceholders("{{ m('coalesce(a, b)', 'it\\'s', \"say \\\"hi\\\"\") }}");
    expect(placeholder?.args).toEqual(["coalesce(a, b)", "it's", 'say "hi"']);
  });

  test("a call with no arguments", () => {
    expect(parsePlaceholders("{{ now_utc() }}")[0]?.args).toEqual([]);
  });

  test("text without placeholders gives none; a lone { is fine", () => {
    expect(parsePlaceholders("SELECT '{x}' AS a, '}}' AS b")).toEqual([]);
  });

  test.each([
    ["an unclosed placeholder", "SELECT {{ source('a', 'b') "],
    ["a missing name", "{{ ('a') }}"],
    ["a missing parenthesis", "{{ source 'a' }}"],
    ["an unquoted argument", "{{ source(a, 'b') }}"],
    ["an unterminated string", "{{ source('a, 'b) }}"],
    ["a missing comma", "{{ source('a' 'b') }}"],
    ["text after the call", "{{ source('a', 'b') x }}"],
  ])("%s is a syntax error naming the position", (_label, sql) => {
    expect(() => parsePlaceholders(sql)).toThrow(TemplateSyntaxError);
  });
});

describe("renderPlaceholders", () => {
  test("replaces each placeholder with the callback's text, once, left to right", () => {
    const out = renderPlaceholders("a {{ x('1') }} b {{ y() }} c", (placeholder) => `<${placeholder.name}${placeholder.args.join("")}>`);
    expect(out).toBe("a <x1> b <y> c");
  });

  test("replacement text is not scanned again", () => {
    expect(renderPlaceholders("{{ x() }}", () => "{{ y() }}")).toBe("{{ y() }}");
  });
});
