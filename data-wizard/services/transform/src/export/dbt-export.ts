/**
 * The dbt export: a dbt project (as a `.tar.gz` made with `Bun.Archive`) with
 * one model per applied virtual table. Templates already use dbt's syntax, so
 * models keep `{{ source() }}` and macro calls as they are; refs become
 * `{{ ref('<schema>__<table>_virtual') }}`. Each model is configured to build a
 * view named `<table>_virtual` in its schema. Macros used by the models are
 * written to `macros/<name>.sql`.
 */
import { renderPlaceholders, parsePlaceholders } from "../compile/template.ts";
import type { MacroDefinition } from "../prompts/macro-catalog.ts";
import { virtualName, type CurrentVersion } from "../types.ts";
import { compileTables } from "../changes/present.ts";
import { dependencyOrdered } from "./order.ts";

/** The project folder inside the archive. */
export const DBT_PROJECT = "data_wizard_transforms";

/**
 * A YAML scalar: JSON strings are valid YAML, and always safe.
 * @param value - Text.
 */
function yamlString(value: string): string {
  return JSON.stringify(value);
}

/**
 * The model name of a virtual table.
 * @param schema - Schema name.
 * @param table - Base table name.
 */
export function modelName(schema: string, table: string): string {
  return `${schema}__${virtualName(table)}`;
}

/**
 * Re-quotes an argument for Jinja.
 * @param value - Argument text.
 */
function jinjaArg(value: string): string {
  return `'${value.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;
}

/**
 * Rewrites a template for dbt: refs name models; sources and macros keep dbt's syntax.
 * @param template - Stored template.
 */
function toDbtSql(template: string): string {
  return renderPlaceholders(template, (placeholder) => {
    if (placeholder.name === "ref") {
      const [schema = "", table = ""] = placeholder.args;
      return `{{ ref(${jinjaArg(modelName(schema, table))}) }}`;
    }
    return `{{ ${placeholder.name}(${placeholder.args.map(jinjaArg).join(", ")}) }}`;
  });
}

/**
 * Builds the project's files, by path inside the archive.
 * @param versions - Current applied versions (no draft).
 * @param macros - Macros by name.
 * @param generatedAt - Timestamp for the README.
 */
export function buildDbtFiles(versions: readonly CurrentVersion[], macros: ReadonlyMap<string, MacroDefinition>, generatedAt: Date): Record<string, string> {
  const ordered = dependencyOrdered(versions, { sources: null, virtual: compileTables(versions), macros, refStyle: "view" });
  const files: Record<string, string> = {};
  const root = DBT_PROJECT;

  files[`${root}/dbt_project.yml`] = [
    `name: ${yamlString(DBT_PROJECT)}`,
    'version: "1.0.0"',
    "config-version: 2",
    'profile: "data_wizard"',
    'model-paths: ["models"]',
    'macro-paths: ["macros"]',
    "",
  ].join("\n");

  // Sources: every original table a template reads.
  const sources = new Map<string, Set<string>>();
  const usedMacros = new Set<string>();
  for (const version of ordered) {
    for (const placeholder of parsePlaceholders(version.sqlTemplate)) {
      if (placeholder.name === "source") {
        const [schema = "", table = ""] = placeholder.args;
        if (!sources.has(schema)) sources.set(schema, new Set());
        sources.get(schema)?.add(table);
      } else if (placeholder.name !== "ref") {
        usedMacros.add(placeholder.name);
      }
    }
  }
  files[`${root}/models/sources.yml`] = [
    "version: 2",
    "sources:",
    ...[...sources.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([schema, tables]) => [
        `  - name: ${yamlString(schema)}`,
        `    schema: ${yamlString(schema)}`,
        "    tables:",
        ...[...tables].sort().map((table) => `      - name: ${yamlString(table)}`),
      ]),
    "",
  ].join("\n");

  // One model per virtual table, plus its columns and key tests.
  const schemaLines = ["version: 2", "models:"];
  for (const version of ordered) {
    const name = modelName(version.schema, version.table);
    const config = `{{ config(materialized='view', schema=${jinjaArg(version.schema)}, alias=${jinjaArg(virtualName(version.table))}) }}`;
    files[`${root}/models/${version.schema}/${name}.sql`] = `${config}\n\n${toDbtSql(version.sqlTemplate)}\n`;
    schemaLines.push(
      `  - name: ${yamlString(name)}`,
      `    description: ${yamlString(version.mode === "replace" ? `Virtual version ${String(version.version)} of ${version.schema}.${version.table}` : `New virtual table (version ${String(version.version)})`)}`,
      "    columns:",
      ...version.columns.flatMap((column) => {
        const lines = [`      - name: ${yamlString(column.name)}`, `        data_type: ${yamlString(column.type)}`];
        // A single-column key gets unique and not_null tests.
        if (version.primaryKey.length === 1 && version.primaryKey[0] === column.name) lines.push("        tests: [unique, not_null]");
        return lines;
      }),
    );
  }
  files[`${root}/models/schema.yml`] = `${schemaLines.join("\n")}\n`;

  for (const name of [...usedMacros].sort()) {
    const macro = macros.get(name);
    if (macro === undefined) continue;
    files[`${root}/macros/${name}.sql`] = `{% macro ${name}(${macro.parameters.join(", ")}) %}\n${macro.template}\n{% endmacro %}\n`;
  }

  files[`${root}/README.md`] = [
    "# Data Wizard transforms",
    "",
    `Generated ${generatedAt.toISOString()}. One model per virtual table, each built as a view named \`<table>_virtual\` in its schema.`,
    "",
    "- `models/sources.yml`: the original tables the models read.",
    "- `models/<schema>/*.sql`: the models (dbt-style `source()`, `ref()`, and macro calls).",
    "- `models/schema.yml`: columns and their types; single-column primary keys are tested `unique` and `not_null`.",
    "- `macros/`: the SQL macros the models call.",
    "",
    'Set up a `data_wizard` profile for your warehouse, then run `dbt run` and `dbt test`. dbt prefixes custom schemas with your target schema by default; override `generate_schema_name` to build the views in the original schemas.',
    "",
  ].join("\n");
  return files;
}

/**
 * Packs the project as a `.tar.gz`.
 * @param files - Paths and contents from {@link buildDbtFiles}.
 */
export async function packDbtProject(files: Record<string, string>): Promise<Uint8Array<ArrayBuffer>> {
  const archive = new Bun.Archive(files, { compress: "gzip" });
  return new Uint8Array(await archive.bytes());
}
