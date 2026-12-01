/**
 * Expands a macro call into plain SQL: the macro's template from
 * `prompts/macros.yaml` with each `{{ parameter }}` replaced by its argument.
 */
import type { MacroDefinition } from "../prompts/macro-catalog.ts";

/**
 * Expands one macro call.
 * @param macro - Macro definition.
 * @param args - The call's arguments (SQL expressions, inserted as is).
 * @throws {Error} When the argument count is wrong.
 */
export function expandMacro(macro: MacroDefinition, args: readonly string[]): string {
  if (args.length !== macro.parameters.length) {
    const count = macro.parameters.length;
    throw new Error(`${macro.name}() takes ${String(count)} argument${count === 1 ? "" : "s"}: (${macro.parameters.map((p) => `'${p}'`).join(", ")})`);
  }
  // One pass, so an argument that looks like {{ x }} is never expanded.
  return macro.template.replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g, (match, name: string) => {
    const index = macro.parameters.indexOf(name);
    return index === -1 ? match : (args[index] ?? match);
  });
}
