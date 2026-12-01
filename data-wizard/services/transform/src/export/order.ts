/**
 * Orders virtual tables so each comes after the tables it refs: the order the
 * exported views must be created in.
 */
import { refsOfTable, tableKey, type CompileContext } from "../compile/compiler.ts";
import type { StoredVersion } from "../types.ts";

/**
 * Sorts versions by dependency, then by name.
 * @param versions - Current applied versions.
 * @param context - Compile context holding the same versions.
 */
export function dependencyOrdered<T extends StoredVersion>(versions: readonly T[], context: CompileContext): T[] {
  const byKey = new Map(versions.map((version) => [tableKey(version.schema, version.table), version]));
  const ordered: T[] = [];
  const placed = new Set<string>();
  const sorted = [...byKey.keys()].sort();
  for (const key of sorted) {
    // A table's refs (already in dependency order) go first, then the table.
    for (const dependency of [...refsOfTable(key, context), key]) {
      const version = byKey.get(dependency);
      if (version !== undefined && !placed.has(dependency)) {
        placed.add(dependency);
        ordered.push(version);
      }
    }
  }
  return ordered;
}
