/**
 * Loads the issue catalog from `catalog.yaml` and validates it. The agent
 * reports issues only by `issueId` plus attributes; names, descriptions, and
 * weights always come from here, so the model can't invent issues or weights.
 * A broken file stops the service at startup with a message naming the entry.
 */
import catalogText from "./catalog.yaml" with { type: "text" };

/** One detectable issue. */
export interface CatalogEntry {
  /** Stable id, stored as column_data_quality.issue_id. */
  issueId: string;
  /** Short name (problem_name). */
  name: string;
  /** What is wrong and why it matters (problem_description). */
  description: string;
  /** How much it adds to the column's 0–5 status. */
  weight: number;
  /** The SPEC check it answers, shown to the agent. */
  check: string;
  /** Attributes the agent should return. */
  attributes: readonly string[];
}

/** Raised when the catalog file is invalid. */
export class CatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CatalogError";
  }
}

/** The fields every entry has, in file order. */
const FIELDS = ["issueId", "name", "description", "weight", "check", "attributes"] as const;

const ID_PATTERN = /^[a-z][a-z0-9_]*$/;

/**
 * True for a plain object (not null or an array).
 * @param value - Any value.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validates one entry.
 * @param raw - Parsed YAML entry.
 * @param where - `<file>: entry <n>` for messages.
 * @throws {CatalogError} Naming the entry and the field.
 */
function parseEntry(raw: unknown, where: string): CatalogEntry {
  if (!isRecord(raw)) throw new CatalogError(`${where}: must be a mapping of ${FIELDS.join(", ")}`);
  const label = typeof raw.issueId === "string" ? `${where} (${raw.issueId})` : where;
  const fail = (problem: string): never => {
    throw new CatalogError(`${label}: ${problem}`);
  };
  const unknownField = Object.keys(raw).find((key) => !(FIELDS as readonly string[]).includes(key));
  if (unknownField !== undefined) fail(`unknown field "${unknownField}"`);

  const { issueId, name, description, weight, check, attributes } = raw;
  if (typeof issueId !== "string" || !ID_PATTERN.test(issueId)) fail("issueId must be lower snake case (e.g. boolean_as_text)");
  for (const [field, value] of [["name", name], ["description", description], ["check", check]] as const) {
    if (typeof value !== "string" || value.trim() === "") fail(`${field} must be non-empty text`);
  }
  if (typeof weight !== "number" || !Number.isFinite(weight) || weight < 0 || weight > 5) {
    fail("weight must be a number from 0 to 5");
  }
  if (!Array.isArray(attributes) || !attributes.every((attribute) => typeof attribute === "string")) {
    fail("attributes must be a list of names (use [] for none)");
  }
  return {
    issueId: issueId as string,
    name: name as string,
    description: description as string,
    weight: weight as number,
    check: check as string,
    attributes: attributes as string[],
  };
}

/**
 * Parses and validates catalog YAML.
 * @param text - YAML text.
 * @param file - File name for messages.
 * @throws {CatalogError} On invalid YAML, a non-list, or a bad or duplicate entry.
 */
export function parseCatalog(text: string, file: string): CatalogEntry[] {
  let value: unknown;
  try {
    value = Bun.YAML.parse(text);
  } catch (error) {
    throw new CatalogError(`${file}: invalid YAML: ${(error as Error).message}`);
  }
  if (!Array.isArray(value) || value.length === 0) throw new CatalogError(`${file}: must be a list of issues`);

  const seen = new Set<string>();
  return value.map((raw, index) => {
    const entry = parseEntry(raw, `${file}: entry ${String(index + 1)}`);
    if (seen.has(entry.issueId)) {
      throw new CatalogError(`${file}: entry ${String(index + 1)} (${entry.issueId}): duplicate issueId`);
    }
    seen.add(entry.issueId);
    return entry;
  });
}

/** Every detectable issue, in file order. */
// Bun's own types declare *.yaml imports as `any` (parsed YAML); with
// `type: "text"` the value is the file's text.
export const CATALOG: readonly CatalogEntry[] = parseCatalog(catalogText as string, "src/prompts/catalog.yaml");

/** Catalog entries by id. */
export const CATALOG_BY_ID: ReadonlyMap<string, CatalogEntry> = new Map(CATALOG.map((entry) => [entry.issueId, entry]));
