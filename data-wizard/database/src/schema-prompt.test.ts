import { describe, expect, test } from "bun:test";
import { buildSchemaPrompt, extractSql, schemaFileName } from "./schema-prompt";

describe("buildSchemaPrompt", () => {
  test("includes table, target schema, columns, and samples", () => {
    const prompt = buildSchemaPrompt({
      dataset: "employee",
      rawSchema: "raw_employee",
      table: "messy_employee_dataset",
      columns: ["employee_id", "age"],
      sampleCsv: "employee_id,age\nEMP1000,25\n",
    });
    expect(prompt).toContain('"raw_employee"."messy_employee_dataset"');
    expect(prompt).toContain('"employee"');
    expect(prompt).toContain("employee_id, age");
    expect(prompt).toContain("EMP1000,25");
  });
});

describe("extractSql", () => {
  test("strips markdown code fences", () => {
    expect(extractSql("Here you go:\n```sql\nSELECT 1;\n```\nThanks")).toBe("SELECT 1;");
  });

  test("returns plain SQL trimmed", () => {
    expect(extractSql("  SELECT 1;\n")).toBe("SELECT 1;");
  });
});

describe("schemaFileName", () => {
  test("joins dataset and table", () => {
    expect(schemaFileName("movielens", "ratings")).toBe("movielens__ratings.sql");
  });
});
