/**
 * Loads the prompt template files and fills their `{{placeholders}}`.
 *
 * The files are imported as text, so they are part of the module graph:
 * `bun run dev` (`--hot`) reloads the service when one is saved. `fill`
 * throws when a template uses a placeholder it wasn't given (a typo) or a
 * given value goes unused (a placeholder was deleted), so a broken template
 * fails a unit test instead of reaching the model.
 */
import evaluationText from "./evaluation.md" with { type: "text" };
import fixText from "./fix.md" with { type: "text" };
import aggregateText from "./queries/aggregate.sql" with { type: "text" };
import topValuesText from "./queries/top-values.sql" with { type: "text" };
import sampleEmptyText from "./sample-empty.md" with { type: "text" };
import sampleText from "./sample.md" with { type: "text" };

/** Raised when a template and its values don't match. */
export class TemplateError extends Error {
  /**
   * @param template - Template file name.
   * @param problem - What is wrong.
   */
  constructor(template: string, problem: string) {
    super(`${template}: ${problem}`);
    this.name = "TemplateError";
  }
}

/** A placeholder: `{{name}}`, where name is letters and digits. */
const PLACEHOLDER = /\{\{([A-Za-z][A-Za-z0-9]*)\}\}/g;

/**
 * Drops one final newline (editors add one; the prompt pieces don't end with one).
 * @param text - File text.
 */
function withoutFinalNewline(text: string): string {
  return text.endsWith("\n") ? text.slice(0, -1) : text;
}

/** Every template, by name. The file each comes from is in `TEMPLATE_FILES`. */
export const TEMPLATES = {
  evaluation: withoutFinalNewline(evaluationText),
  sample: withoutFinalNewline(sampleText),
  sampleEmpty: withoutFinalNewline(sampleEmptyText),
  fix: withoutFinalNewline(fixText),
  aggregate: withoutFinalNewline(aggregateText),
  topValues: withoutFinalNewline(topValuesText),
} as const;

/** A template's name. */
export type TemplateName = keyof typeof TEMPLATES;

/** The file behind each template (for error messages). */
export const TEMPLATE_FILES: Readonly<Record<TemplateName, string>> = {
  evaluation: "evaluation.md",
  sample: "sample.md",
  sampleEmpty: "sample-empty.md",
  fix: "fix.md",
  aggregate: "queries/aggregate.sql",
  topValues: "queries/top-values.sql",
};

/**
 * Lists a template's placeholders, each once, in order of first use.
 * @param template - Template text.
 */
export function placeholdersOf(template: string): string[] {
  return [...new Set([...template.matchAll(PLACEHOLDER)].map((match) => match[1] ?? ""))];
}

/**
 * Fills a template's placeholders in one pass (inserted values are never
 * scanned again). When a placeholder is the first thing on its line, every
 * line of a multi-line value gets that line's indent, so lists and SQL stay aligned.
 * @param template - Template text.
 * @param values - Placeholder name → text.
 * @param templateName - File name for error messages.
 * @throws {TemplateError} On an unknown placeholder or an unused value.
 */
export function fill(template: string, values: Readonly<Record<string, string>>, templateName: string): string {
  const unused = new Set(Object.keys(values));
  const filled = template.replace(PLACEHOLDER, (_match, name: string, offset: number) => {
    const value = values[name];
    if (value === undefined) throw new TemplateError(templateName, `unknown placeholder {{${name}}}`);
    unused.delete(name);
    // The text between the start of the line and the placeholder.
    const lineStart = template.lastIndexOf("\n", offset - 1) + 1;
    const before = template.slice(lineStart, offset);
    return /^[ \t]+$/.test(before) ? value.replaceAll("\n", `\n${before}`) : value;
  });
  const [firstUnused] = unused;
  if (firstUnused !== undefined) throw new TemplateError(templateName, `the value "${firstUnused}" is not used`);
  return filled;
}

/**
 * Fills one of the named templates.
 * @param name - Template name.
 * @param values - Placeholder name → text.
 * @throws {TemplateError} On an unknown placeholder or an unused value.
 */
export function render(name: TemplateName, values: Readonly<Record<string, string>>): string {
  return fill(TEMPLATES[name], values, TEMPLATE_FILES[name]);
}
