/**
 * Static checks on the example datasets that seed demo-warehouse.
 *
 * Needs no Docker or database, so it catches a moved or renamed CSV before
 * setup.sh fails inside the container:
 *   bun test scripts/dev/databases/tests/datasets.test.ts
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const REPO_ROOT = join(import.meta.dir, "..", "..", "..", "..");
const DATASETS_DIR = join(REPO_ROOT, "datasets");
const LOAD_SQL = join(import.meta.dir, "..", "sql", "21-demo-warehouse-load.sql");

/**
 * Returns every CSV path the load script reads, relative to the datasets folder.
 * The container mounts `datasets/` at `/datasets`, so `/datasets/a/b.csv` maps to `a/b.csv`.
 * @param sql - Contents of the load script.
 */
function copySourcePaths(sql: string): string[] {
  return [...sql.matchAll(/FROM\s+'\/datasets\/([^']+)'/g)].map((match) => match[1] as string);
}

/**
 * Lists the dataset folders: one per source dataset, directly under `datasets/`.
 */
function datasetFolders(): string[] {
  return readdirSync(DATASETS_DIR).filter((name) => statSync(join(DATASETS_DIR, name)).isDirectory());
}

describe("datasets", () => {
  test("every CSV the load script reads exists under datasets/", () => {
    const paths = copySourcePaths(readFileSync(LOAD_SQL, "utf8"));
    expect(paths).toHaveLength(7);
    const missing = paths.filter((path) => !existsSync(join(DATASETS_DIR, path)));
    expect(missing).toEqual([]);
  });

  test("every CSV sits in a dataset folder, not loose in datasets/", () => {
    const loose = readdirSync(DATASETS_DIR).filter((name) => name.endsWith(".csv"));
    expect(loose).toEqual([]);
  });

  test("every dataset folder has a README.md and a LICENSE.md", () => {
    const folders = datasetFolders();
    expect(folders.length).toBeGreaterThan(0);
    const incomplete = folders.flatMap((folder) =>
      ["README.md", "LICENSE.md"]
        .filter((file) => !existsSync(join(DATASETS_DIR, folder, file)))
        .map((file) => `${folder}/${file}`),
    );
    expect(incomplete).toEqual([]);
  });
});
