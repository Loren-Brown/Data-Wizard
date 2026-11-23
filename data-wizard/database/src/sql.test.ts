import { describe, expect, test } from "bun:test";
import {
  buildCopySql,
  buildRawTableSql,
  firstLine,
  hasBareCarriageReturns,
  parseCsvLine,
  toColumnNames,
  toIdentifier,
} from "./sql";

describe("line endings", () => {
  test("firstLine splits on LF, CRLF, or bare CR", () => {
    expect(firstLine("a,b\nc,d")).toBe("a,b");
    expect(firstLine("a,b\r\nc,d")).toBe("a,b");
    expect(firstLine("a,b\rc,d")).toBe("a,b");
  });

  test("hasBareCarriageReturns detects CR-only files but not CRLF or LF", () => {
    expect(hasBareCarriageReturns("a\rb\r")).toBe(true);
    expect(hasBareCarriageReturns("a\r\nb\r\n")).toBe(false);
    expect(hasBareCarriageReturns("a\nb\n")).toBe(false);
  });
});

describe("toIdentifier", () => {
  test("snake-cases and strips punctuation", () => {
    expect(toIdentifier("Join Date")).toBe("join_date");
    expect(toIdentifier("Print Run Size (k)")).toBe("print_run_size_k");
    expect(toIdentifier("Employee_ID")).toBe("employee_id");
  });

  test("prefixes identifiers starting with a digit", () => {
    expect(toIdentifier("2020 Sales")).toBe("c_2020_sales");
  });

  test("falls back to col_<n> for empty headers", () => {
    expect(toIdentifier("", 3)).toBe("col_3");
    expect(toIdentifier("???", 0)).toBe("col_0");
  });
});

describe("parseCsvLine", () => {
  test("handles quotes, embedded commas, and escaped quotes", () => {
    expect(parseCsvLine('"ID","Name, Full","Say ""hi"""')).toEqual([
      "ID",
      "Name, Full",
      'Say "hi"',
    ]);
    expect(parseCsvLine("a,,c")).toEqual(["a", "", "c"]);
  });

  test("strips a UTF-8 BOM", () => {
    expect(parseCsvLine("\uFEFFid,name")).toEqual(["id", "name"]);
  });
});

describe("toColumnNames", () => {
  test("de-duplicates repeated headers", () => {
    expect(toColumnNames(["ID", "id", "Id", "name"])).toEqual(["id", "id_2", "id_3", "name"]);
  });
});

describe("buildRawTableSql", () => {
  test("creates schema, drops and recreates an all-text table", () => {
    const sql = buildRawTableSql("raw_employee", "staff", ["id", "join_date"]);
    expect(sql).toContain('CREATE SCHEMA IF NOT EXISTS "raw_employee";');
    expect(sql).toContain('DROP TABLE IF EXISTS "raw_employee"."staff";');
    expect(sql).toContain('CREATE TABLE "raw_employee"."staff" ("id" text, "join_date" text);');
  });
});

describe("buildCopySql", () => {
  test("copies from stdin as CSV with a header", () => {
    expect(buildCopySql("raw_employee", "staff", ["id", "join_date"])).toBe(
      'COPY "raw_employee"."staff" ("id", "join_date") FROM STDIN WITH (FORMAT csv, HEADER true)',
    );
  });
});
