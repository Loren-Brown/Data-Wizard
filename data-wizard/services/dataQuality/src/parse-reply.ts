/**
 * Extracts and validates the Inspector's JSON reply:
 *   {"columns": [{"column", "issues": [{"issueId", "attributes": [{"name", "value"}]}]}], "clean": [names]}
 * Structured output normally enforces the shape; this parser is the check for
 * what the schema can't express (every column exactly once) and the fallback
 * for models that ignore it. It accepts plain JSON, a fenced ```json block, or
 * JSON with text around it (the outermost {…}), and an attributes object as
 * well as name/value pairs. Errors are readable: they are sent back to the agent.
 */
import type { Finding } from "./scoring.ts";

/** Parsed findings by column name (clean columns map to `[]`). */
export type ParsedReply = { ok: true; columns: Map<string, Finding[]> } | { ok: false; errors: string[] };

/** Most example values kept per attribute. */
export const MAX_EXAMPLES = 3;

/**
 * Finds the JSON text in a reply.
 * @param reply - The agent's final text.
 */
function extractJson(reply: string): string | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(reply);
  if (fenced?.[1] !== undefined) return fenced[1].trim();
  const start = reply.indexOf("{");
  const end = reply.lastIndexOf("}");
  return start >= 0 && end > start ? reply.slice(start, end + 1) : null;
}

/**
 * True for a plain object (not null or an array).
 * @param value - Any value.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Decodes an attribute value: JSON text becomes its value; other text stays a string.
 * @param value - The pair's value.
 */
function decodeValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

/**
 * Reads an issue's attributes (name/value pairs or an object) and keeps at
 * most {@link MAX_EXAMPLES} examples.
 * @param raw - The issue's `attributes` field.
 * @param where - Location for error messages.
 * @param errors - Collects errors.
 * @returns The attributes, or `null` when they are invalid.
 */
function readAttributes(raw: unknown, where: string, errors: string[]): Record<string, unknown> | null {
  let attributes: Record<string, unknown>;
  if (raw === undefined) attributes = {};
  else if (isRecord(raw)) attributes = { ...raw };
  else if (Array.isArray(raw)) {
    attributes = {};
    for (const [index, pair] of raw.entries()) {
      if (!isRecord(pair) || typeof pair.name !== "string") {
        errors.push(`${where}.attributes[${String(index)}] must be {"name": string, "value": string}.`);
        return null;
      }
      attributes[pair.name] = decodeValue(pair.value);
    }
  } else {
    errors.push(`${where}.attributes must be an array of name/value pairs.`);
    return null;
  }
  if (Array.isArray(attributes.examples)) attributes.examples = attributes.examples.slice(0, MAX_EXAMPLES);
  return attributes;
}

/**
 * Parses and validates a reply.
 * @param reply - The agent's final text.
 * @param expectedColumns - The columns asked about; each must appear exactly once, in `columns` or `clean`.
 */
export function parseReply(reply: string, expectedColumns: readonly string[]): ParsedReply {
  const json = extractJson(reply);
  if (json === null) return { ok: false, errors: ["The reply contains no JSON object."] };
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch (error) {
    return { ok: false, errors: [`The JSON is invalid: ${(error as Error).message}`] };
  }
  if (!isRecord(value) || !Array.isArray(value.columns)) {
    return { ok: false, errors: ['The JSON must be an object with a "columns" array.'] };
  }
  const clean = value.clean ?? [];
  if (!Array.isArray(clean) || !clean.every((name) => typeof name === "string")) {
    return { ok: false, errors: ['"clean" must be an array of column names.'] };
  }

  const errors: string[] = [];
  const expected = new Set(expectedColumns);
  const columns = new Map<string, Finding[]>();

  /**
   * Records one column, checking it was asked about and appears once.
   * @param name - Column name.
   * @param findings - Its findings.
   * @param where - Location for error messages.
   */
  const add = (name: string, findings: Finding[], where: string): void => {
    if (!expected.has(name)) errors.push(`${where}: "${name}" was not one of the columns asked about.`);
    else if (columns.has(name)) errors.push(`"${name}" appears more than once (list each column once, in "columns" or "clean").`);
    else columns.set(name, findings);
  };

  for (const [index, entry] of value.columns.entries()) {
    const where = `columns[${String(index)}]`;
    if (!isRecord(entry) || typeof entry.column !== "string") {
      errors.push(`${where} must be an object with a string "column".`);
      continue;
    }
    if (!Array.isArray(entry.issues)) {
      errors.push(`"${entry.column}": "issues" must be an array.`);
      continue;
    }
    const findings: Finding[] = [];
    for (const [issueIndex, issue] of entry.issues.entries()) {
      const issueWhere = `"${entry.column}".issues[${String(issueIndex)}]`;
      if (!isRecord(issue) || typeof issue.issueId !== "string") {
        errors.push(`${issueWhere} must have a string "issueId".`);
        continue;
      }
      const attributes = readAttributes(issue.attributes, issueWhere, errors);
      if (attributes !== null) findings.push({ issueId: issue.issueId, attributes });
    }
    add(entry.column, findings, where);
  }
  for (const [index, name] of clean.entries()) add(name, [], `clean[${String(index)}]`);

  for (const name of expectedColumns) {
    if (!columns.has(name) && !errors.some((error) => error.includes(`"${name}"`))) {
      errors.push(`Column "${name}" is missing from the reply.`);
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, columns };
}
