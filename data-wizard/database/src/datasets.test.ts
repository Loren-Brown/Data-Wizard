import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DATASETS,
  DEFAULT_DATASETS_DIR,
  csvFilesFor,
  findCsvFiles,
  rawSchemaFor,
} from "./datasets";

describe("DATASETS manifest", () => {
  test("every source exists in Example Datasets", () => {
    for (const dataset of DATASETS) {
      expect(existsSync(join(DEFAULT_DATASETS_DIR, dataset.source))).toBe(true);
    }
  });

  test("never references xlsx files", () => {
    for (const dataset of DATASETS) {
      expect(dataset.source.toLowerCase()).not.toContain(".xlsx");
    }
  });

  test("every dataset resolves to at least one csv", () => {
    for (const dataset of DATASETS) {
      expect(csvFilesFor(dataset, DEFAULT_DATASETS_DIR).length).toBeGreaterThan(0);
    }
  });
});

describe("rawSchemaFor", () => {
  test("prefixes the dataset name with raw_", () => {
    expect(rawSchemaFor("movielens")).toBe("raw_movielens");
  });
});

describe("findCsvFiles / csvFilesFor", () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "dw-csv-"));
    mkdirSync(join(dir, "nested"));
    mkdirSync(join(dir, "__MACOSX"));
    writeFileSync(join(dir, "a.csv"), "x\n");
    writeFileSync(join(dir, "nested", "b.CSV"), "x\n");
    writeFileSync(join(dir, "README.txt"), "x\n");
    writeFileSync(join(dir, "book.xlsx"), "x\n");
    writeFileSync(join(dir, "__MACOSX", "._a.csv"), "x\n");
    writeFileSync(join(dir, ".hidden.csv"), "x\n");
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  test("returns only csv files recursively, skipping __MACOSX and dotfiles", () => {
    const found = findCsvFiles(dir).map((p) => p.slice(dir.length + 1));
    expect(found.sort()).toEqual(["a.csv", join("nested", "b.CSV")]);
  });

  test("a single-file source resolves to that file", () => {
    expect(csvFilesFor({ name: "x", source: "a.csv" }, dir)).toEqual([join(dir, "a.csv")]);
  });
});
