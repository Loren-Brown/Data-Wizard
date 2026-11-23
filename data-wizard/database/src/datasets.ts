import { readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

export interface Dataset {
  name: string;
  /** CSV file or directory of CSVs, relative to the datasets directory. */
  source: string;
}

export const DATASETS: Dataset[] = [
  { name: "employee", source: "Messy_Employee_dataset.csv" },
  { name: "movielens", source: "ml-latest-small" },
  { name: "olympics", source: "olympic-athletes-and-results" },
];

export const DATABASE_DIR = resolve(import.meta.dir, "..");
export const DEFAULT_DATASETS_DIR = resolve(DATABASE_DIR, "../../Example Datasets");
export const CACHE_DIR = join(DATABASE_DIR, ".cache");
export const SCHEMAS_DIR = join(DATABASE_DIR, "schemas");

export const rawSchemaFor = (dataset: string) => `raw_${dataset}`;

export function findCsvFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry.startsWith(".") || entry === "__MACOSX") continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      results.push(...findCsvFiles(path));
    } else if (entry.toLowerCase().endsWith(".csv")) {
      results.push(path);
    }
  }
  return results;
}

export function csvFilesFor(dataset: Dataset, datasetsDir: string): string[] {
  const path = join(datasetsDir, dataset.source);
  return statSync(path).isDirectory() ? findCsvFiles(path) : [path];
}
