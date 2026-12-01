/**
 * Parses the placeholders in a SELECT template. A placeholder is a dbt-style
 * call, `{{ name('arg', "arg", …) }}`: a name, then quoted string arguments
 * (single or double quotes, backslash escapes). The same syntax is used for
 * `source()`, `ref()`, and macros, so templates export to dbt almost as is.
 */

/** One placeholder found in a template. */
export interface Placeholder {
  /** Offset of `{{`. */
  start: number;
  /** Offset just after `}}`. */
  end: number;
  name: string;
  args: string[];
}

/** Raised when a placeholder can't be parsed. */
export class TemplateSyntaxError extends Error {
  /**
   * @param message - What is wrong.
   * @param position - Offset in the template.
   * @param template - The template, for a short excerpt.
   */
  constructor(message: string, position: number, template: string) {
    super(`Bad placeholder at character ${String(position + 1)} (near "${template.slice(position, position + 30)}"): ${message}`);
    this.name = "TemplateSyntaxError";
  }
}

/**
 * Reads one placeholder starting at `{{`.
 * @param template - Template text.
 * @param start - Offset of `{{`.
 * @throws {TemplateSyntaxError} When it isn't `{{ name('arg', …) }}`.
 */
function readPlaceholder(template: string, start: number): Placeholder {
  let index = start + 2;
  /** Skips whitespace. */
  const skipSpace = (): void => {
    while (index < template.length && /\s/.test(template[index] ?? "")) index += 1;
  };
  /**
   * Throws a syntax error at the current position.
   * @param message - What was expected.
   */
  const fail = (message: string): never => {
    throw new TemplateSyntaxError(message, Math.min(index, template.length - 1), template);
  };

  skipSpace();
  const name = /^[A-Za-z_][A-Za-z0-9_]*/.exec(template.slice(index))?.[0];
  if (name === undefined) return fail("expected a name, e.g. {{ source('schema', 'table') }}");
  index += name.length;
  skipSpace();
  if (template[index] !== "(") return fail(`expected "(" after ${name}`);
  index += 1;

  // Arguments: quoted strings separated by commas.
  const args: string[] = [];
  skipSpace();
  if (template[index] === ")") {
    index += 1;
  } else {
    for (;;) {
      const quote = template[index];
      if (quote !== "'" && quote !== '"') return fail("arguments must be quoted strings");
      index += 1;
      let value = "";
      for (;;) {
        const char = template[index];
        if (char === undefined) return fail("unterminated string");
        index += 1;
        if (char === "\\") {
          const escaped = template[index];
          if (escaped === undefined) return fail("unterminated string");
          value += escaped;
          index += 1;
        } else if (char === quote) {
          break;
        } else {
          value += char;
        }
      }
      args.push(value);
      skipSpace();
      if (template[index] === ",") {
        index += 1;
        skipSpace();
        continue;
      }
      if (template[index] === ")") {
        index += 1;
        break;
      }
      return fail('expected "," or ")" between arguments');
    }
  }
  skipSpace();
  if (!template.startsWith("}}", index)) return fail('expected "}}" to close the placeholder');
  return { start, end: index + 2, name, args };
}

/**
 * Finds every placeholder in a template, left to right.
 * @param template - Template text.
 * @throws {TemplateSyntaxError} On a malformed placeholder.
 */
export function parsePlaceholders(template: string): Placeholder[] {
  const found: Placeholder[] = [];
  let from = 0;
  for (;;) {
    const start = template.indexOf("{{", from);
    if (start === -1) return found;
    const placeholder = readPlaceholder(template, start);
    found.push(placeholder);
    from = placeholder.end;
  }
}

/**
 * Replaces every placeholder with text from a callback, in one pass (the
 * replacement text is never scanned again).
 * @param template - Template text.
 * @param replace - Returns the text for one placeholder.
 * @throws {TemplateSyntaxError} On a malformed placeholder.
 */
export function renderPlaceholders(template: string, replace: (placeholder: Placeholder) => string): string {
  let out = "";
  let from = 0;
  for (const placeholder of parsePlaceholders(template)) {
    out += template.slice(from, placeholder.start) + replace(placeholder);
    from = placeholder.end;
  }
  return out + template.slice(from);
}
