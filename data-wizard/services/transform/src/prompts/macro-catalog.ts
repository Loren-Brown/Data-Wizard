/**
 * Loads the macro catalog from `macros.yaml` and validates it. Macros stand in
 * for SQL functions: a call in a template is expanded to plain SQL (see
 * `compile/macros.ts`). A broken file stops the service at startup with a
 * message naming the entry.
 */
import macrosText from "./macros.yaml" with { type: "text" };

/** One macro. */
export interface MacroDefinition {
  /** snake_case name, used as `{{ name('arg', …) }}`. */
  name: string;
  /** Shown to the agent. */
  description: string;
  /** Parameter names, in call order. */
  parameters: readonly string[];
  /** SQL using `{{ parameter }}` for each parameter. */
  template: string;
}

/** Raised when the macro file is invalid. */
export class MacroCatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MacroCatalogError";
  }
}

const NAME_PATTERN = /^[a-z][a-z0-9_]*$/;

/** Names a macro can't take: the built-in placeholders. */
const RESERVED = new Set(["source", "ref"]);

/**
 * Validates one entry.
 * @param raw - Parsed YAML entry.
 * @param where - `<file>: entry <n>` for messages.
 */
function parseEntry(raw: unknown, where: string): MacroDefinition {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new MacroCatalogError(`${where}: must be a mapping`);
  const record = raw as Record<string, unknown>;
  const label = typeof record.name === "string" ? `${where} (${record.name})` : where;
  const fail = (problem: string): never => {
    throw new MacroCatalogError(`${label}: ${problem}`);
  };
  const unknownField = Object.keys(record).find((key) => !["name", "description", "parameters", "template"].includes(key));
  if (unknownField !== undefined) fail(`unknown field "${unknownField}"`);
  const { name, description, parameters, template } = record;
  if (typeof name !== "string" || !NAME_PATTERN.test(name)) fail("name must be snake_case");
  if (RESERVED.has(name as string)) fail(`name can't be ${String(name)}`);
  if (typeof description !== "string" || description.trim() === "") fail("description must be non-empty text");
  if (!Array.isArray(parameters) || !parameters.every((p) => typeof p === "string" && NAME_PATTERN.test(p))) {
    fail("parameters must be a list of snake_case names");
  }
  if (typeof template !== "string" || template.trim() === "") fail("template must be non-empty SQL");
  const params = parameters as string[];
  for (const parameter of params) {
    if (!new RegExp(`\\{\\{\\s*${parameter}\\s*\\}\\}`).test(template as string)) fail(`template never uses {{ ${parameter} }}`);
  }
  // Only {{ parameter }} references are allowed: no calls, no unknown names.
  for (const match of (template as string).matchAll(/\{\{([^}]*)\}\}/g)) {
    const inner = (match[1] ?? "").trim();
    if (!params.includes(inner)) fail(`template uses {{ ${inner} }}, which isn't a parameter`);
  }
  return { name: name as string, description: description as string, parameters: params, template: template as string };
}

/**
 * Parses and validates macro YAML.
 * @param text - YAML text.
 * @param file - File name for messages.
 * @throws {MacroCatalogError} On invalid YAML, a non-list, or a bad or duplicate entry.
 */
export function parseMacros(text: string, file: string): MacroDefinition[] {
  let value: unknown;
  try {
    value = Bun.YAML.parse(text);
  } catch (error) {
    throw new MacroCatalogError(`${file}: invalid YAML: ${(error as Error).message}`);
  }
  if (!Array.isArray(value)) throw new MacroCatalogError(`${file}: must be a list of macros`);
  const seen = new Set<string>();
  return value.map((raw, index) => {
    const macro = parseEntry(raw, `${file}: entry ${String(index + 1)}`);
    if (seen.has(macro.name)) throw new MacroCatalogError(`${file}: entry ${String(index + 1)} (${macro.name}): duplicate name`);
    seen.add(macro.name);
    return macro;
  });
}

// Bun's own types declare *.yaml imports as `any` (parsed YAML); with
// `type: "text"` the value is the file's text.
/** Every macro, in file order. */
export const MACROS: readonly MacroDefinition[] = parseMacros(macrosText as string, "src/prompts/macros.yaml");

/** Macros by name. */
export const MACROS_BY_NAME: ReadonlyMap<string, MacroDefinition> = new Map(MACROS.map((macro) => [macro.name, macro]));
