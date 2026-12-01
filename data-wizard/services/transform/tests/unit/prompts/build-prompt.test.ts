/** Tests for the fix and repair messages (transform service plan). */
import { describe, expect, test } from "bun:test";
import { buildFixPrompt, buildRepairPrompt, EXAMPLE_REPLY, type FixPromptInput } from "../../../src/prompts/build-prompt.ts";
import { MACROS } from "../../../src/prompts/macro-catalog.ts";
import { DESCRIPTION, MESSY_SAMPLE, MESSY_TABLE, STATUS_ISSUES, currentVersion } from "../../helpers/fakes.ts";

const INPUT: FixPromptInput = {
  target: { warehouseConnectionId: "c", schema: "employee", table: "messy", column: "status" },
  issues: STATUS_ISSUES,
  table: MESSY_TABLE,
  currentTemplate: null,
  sample: MESSY_SAMPLE,
  valueChars: 10,
  description: DESCRIPTION,
  virtualTables: [],
  macros: MACROS,
};

describe("buildFixPrompt", () => {
  const prompt = buildFixPrompt(INPUT);

  test("names the target column and lists each issue with its evidence", () => {
    expect(prompt).toContain('column "status" of table "employee"."messy"');
    expect(prompt).toContain('- "status": status_synonymous_values (Duplicate states).');
    expect(prompt).toContain('Evidence: {"groups":[["Active","active"]]}');
  });

  test("shows the original columns, the sample (cut), and no current version", () => {
    expect(prompt).toContain('- "employee_id" integer, primary key, not null');
    expect(prompt).toContain('[1,"Active","ana@examp…"');
    expect(prompt).toContain("has no virtual version yet");
  });

  test("an existing virtual version is shown to be edited, not stacked", () => {
    const edited = buildFixPrompt({ ...INPUT, currentTemplate: "SELECT 1 FROM {{ source('employee', 'messy') }}" });
    expect(edited).toContain("return a complete replacement");
    expect(edited).toContain("SELECT 1 FROM {{ source('employee', 'messy') }}");
  });

  test("lists other tables, virtual tables to ref, every macro, and the compact example", () => {
    expect(prompt).toContain('- "employee"."zones": zone_id integer');
    expect(prompt).toContain("(none yet)");
    for (const macro of MACROS) expect(prompt).toContain(`${macro.name}(${macro.parameters.join(", ")})`);
    expect(prompt).toContain(JSON.stringify(EXAMPLE_REPLY));
    const withRefs = buildFixPrompt({ ...INPUT, virtualTables: [currentVersion({ table: "zones", mode: "replace" })] });
    expect(withRefs).toContain(`ref('employee', 'zones') (served as "employee"."zones_virtual")`);
  });

  test("an empty sample says so", () => {
    expect(buildFixPrompt({ ...INPUT, sample: [] })).toContain("The original table has no rows in the sample.");
  });
});

test("the repair message quotes each error", () => {
  expect(buildRepairPrompt(["employee.messy: unknown table employee.nope in source()"])).toContain(
    "- employee.messy: unknown table employee.nope in source()",
  );
});
