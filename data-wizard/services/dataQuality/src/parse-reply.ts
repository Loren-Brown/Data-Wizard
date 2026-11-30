/**
 * Extracts and validates the Inspector's JSON reply. Accepts plain JSON, a
 * fenced ```json block, or JSON with text around it (the outermost {…}).
 * Validation is by hand (no schema library) and returns readable errors that
 * are sent back to the agent to fix.
 */
import type { Finding } from "./scoring.ts";

/** Parsed findings by column name. */
export type ParsedReply = { ok: true; columns: Map<string, Finding[]> } | { ok: false; errors: string[] };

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
 * Parses and validates a reply.
 * @param reply - The agent's final text.
 * @param expectedColumns - The columns that were asked about; each must appear once.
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

  const errors: string[] = [];
  const expected = new Set(expectedColumns);
  const columns = new Map<string, Finding[]>();
  for (const [index, entry] of value.columns.entries()) {
    if (!isRecord(entry) || typeof entry.column !== "string") {
      errors.push(`columns[${String(index)}] must be an object with a string "column".`);
      continue;
    }
    const name = entry.column;
    if (!expected.has(name)) {
      errors.push(`columns[${String(index)}]: "${name}" was not one of the columns asked about.`);
      continue;
    }
    if (columns.has(name)) {
      errors.push(`"${name}" appears more than once.`);
      continue;
    }
    if (!Array.isArray(entry.issues)) {
      errors.push(`"${name}": "issues" must be an array (use [] for none).`);
      continue;
    }
    const findings: Finding[] = [];
    for (const [issueIndex, issue] of entry.issues.entries()) {
      if (!isRecord(issue) || typeof issue.issueId !== "string") {
        errors.push(`"${name}".issues[${String(issueIndex)}] must have a string "issueId".`);
        continue;
      }
      const attributes = issue.attributes === undefined ? {} : issue.attributes;
      if (!isRecord(attributes)) {
        errors.push(`"${name}".issues[${String(issueIndex)}].attributes must be an object.`);
        continue;
      }
      findings.push({ issueId: issue.issueId, attributes });
    }
    columns.set(name, findings);
  }
  for (const name of expectedColumns) {
    if (!columns.has(name) && !errors.some((error) => error.includes(`"${name}"`))) {
      errors.push(`Column "${name}" is missing from the reply.`);
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, columns };
}
