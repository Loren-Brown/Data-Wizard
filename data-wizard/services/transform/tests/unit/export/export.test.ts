/** Tests for the SQL and dbt exports (transform service plan). */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { buildDbtFiles } from "../../../src/export/dbt-export.ts";
import { buildSqlExport } from "../../../src/export/sql-export.ts";
import { MACROS_BY_NAME } from "../../../src/prompts/macro-catalog.ts";
import { transformReply } from "../../helpers/fake-agent.ts";
import { CONNECTION, currentVersion } from "../../helpers/fakes.ts";
import { createTestService, errorCode, errorField, type TestService } from "../../helpers/http-helpers.ts";

const AT = new Date("2026-11-30T08:00:00.000Z");

/** A split: messy (replace) and a new table that refs it. */
const SPLIT = [
  currentVersion({
    table: "skills",
    mode: "new",
    version: 1,
    sqlTemplate: "SELECT m.employee_id, skill FROM {{ ref('employee', 'messy') }} m CROSS JOIN LATERAL unnest({{ split_list('m.skills', ',') }}) AS skill",
    columns: [
      { name: "employee_id", type: "integer" },
      { name: "skill", type: "text" },
    ],
    primaryKey: [],
  }),
  currentVersion({
    version: 2,
    sqlTemplate: "SELECT t.employee_id, {{ title_case('t.status') }} AS status, t.skills FROM {{ source('employee', 'messy') }} AS t",
  }),
];

describe("buildSqlExport", () => {
  const sql = buildSqlExport(SPLIT, MACROS_BY_NAME, AT);

  test("creates _virtual views in dependency order, with macros expanded and refs to the exported views", () => {
    expect(sql).toContain('CREATE SCHEMA IF NOT EXISTS "employee";');
    const messy = sql.indexOf('CREATE OR REPLACE VIEW "employee"."messy_virtual" AS');
    const skills = sql.indexOf('CREATE OR REPLACE VIEW "employee"."skills_virtual" AS');
    expect(messy).toBeGreaterThan(-1);
    expect(skills).toBeGreaterThan(messy);
    expect(sql).toContain('FROM "employee"."messy_virtual" m');
    expect(sql).toContain("initcap(btrim((t.status)::text))");
    expect(sql).not.toContain("{{");
    expect(sql).toContain("-- employee.messy_virtual (version 2): replaces \"employee\".\"messy\"");
  });
});

describe("buildDbtFiles", () => {
  const files = buildDbtFiles(SPLIT, MACROS_BY_NAME, AT);
  const root = "data_wizard_transforms";

  test("writes the project, sources, one model per table, schema tests, and the macros used", () => {
    expect(Object.keys(files).sort()).toEqual(
      [
        `${root}/README.md`,
        `${root}/dbt_project.yml`,
        `${root}/macros/split_list.sql`,
        `${root}/macros/title_case.sql`,
        `${root}/models/employee/employee__messy_virtual.sql`,
        `${root}/models/employee/employee__skills_virtual.sql`,
        `${root}/models/schema.yml`,
        `${root}/models/sources.yml`,
      ].sort(),
    );
  });

  test("models keep source() and macro calls, refs name models, and the config builds <table>_virtual", () => {
    const skills = files[`${root}/models/employee/employee__skills_virtual.sql`] ?? "";
    expect(skills).toContain("{{ config(materialized='view', schema='employee', alias='skills_virtual') }}");
    expect(skills).toContain("{{ ref('employee__messy_virtual') }}");
    expect(skills).toContain("{{ split_list('m.skills', ',') }}");
    expect(files[`${root}/models/employee/employee__messy_virtual.sql`]).toContain("{{ source('employee', 'messy') }}");
  });

  test("sources list the original tables; schema.yml tests single-column keys; macros are Jinja", () => {
    expect(files[`${root}/models/sources.yml`]).toContain('  - name: "employee"\n    schema: "employee"\n    tables:\n      - name: "messy"');
    expect(files[`${root}/models/schema.yml`]).toContain('      - name: "employee_id"\n        data_type: "integer"\n        tests: [unique, not_null]');
    expect(files[`${root}/macros/title_case.sql`]).toBe("{% macro title_case(value) %}\ninitcap(btrim(({{ value }})::text))\n{% endmacro %}\n");
    expect(Bun.YAML.parse(files[`${root}/models/schema.yml`] ?? "")).toBeDefined();
    expect(Bun.YAML.parse(files[`${root}/dbt_project.yml`] ?? "")).toMatchObject({ name: "data_wizard_transforms", "config-version": 2 });
  });
});

describe("GET /transform/export", () => {
  let service: TestService;

  beforeEach(async () => {
    service = createTestService();
    service.agent.script.push({ kind: "reply", text: transformReply() });
    await service.call("POST", "/transform/fix", { warehouseConnectionId: CONNECTION.id, schema: "employee", table: "messy", column: "status" });
  });

  afterEach(async () => {
    await service.stop();
  });

  test("a draft is never exported: 409 nothing_to_export", async () => {
    expect(errorCode((await service.call("GET", `/transform/export/${CONNECTION.id}?format=sql`)).body)).toBe("nothing_to_export");
  });

  test("format=sql downloads a .sql attachment", async () => {
    await service.call("POST", `/transform/changes/${CONNECTION.id}/approve`);
    const result = await service.call("GET", `/transform/export/${CONNECTION.id}?format=sql`);
    expect(result.status).toBe(200);
    expect(result.headers.get("Content-Type")).toContain("application/sql");
    expect(result.headers.get("Content-Disposition")).toMatch(/^attachment; filename="data-wizard-transforms-\d{4}-\d{2}-\d{2}\.sql"$/);
    expect(result.body as string).toContain('CREATE OR REPLACE VIEW "employee"."messy_virtual" AS');
  });

  test("format=dbt downloads a .tar.gz that unpacks to the project", async () => {
    await service.call("POST", `/transform/changes/${CONNECTION.id}/approve`);
    const result = await service.call("GET", `/transform/export/${CONNECTION.id}?format=dbt`);
    expect(result.headers.get("Content-Type")).toBe("application/gzip");
    expect(result.headers.get("Content-Disposition")).toContain(".tar.gz");
    const files = await new Bun.Archive(result.bytes).files();
    expect([...files.keys()]).toContain("data_wizard_transforms/models/employee/employee__messy_virtual.sql");
  });

  test("an unknown format is 400 naming the field", async () => {
    const result = await service.call("GET", `/transform/export/${CONNECTION.id}?format=zip`);
    expect(result.status).toBe(400);
    expect(errorField(result.body)).toBe("format");
  });
});
