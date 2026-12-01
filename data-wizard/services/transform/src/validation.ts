/**
 * Request validation: path parameters and JSON bodies. Every failure is an
 * HttpError naming the problem (and, for bodies, the field).
 */
import { HttpError } from "./http.ts";
import type { FixTarget } from "./types.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Export formats. */
export const EXPORT_FORMATS = ["sql", "dbt"] as const;

/** An export format. */
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

/**
 * Builds a `400 validation_failed` error.
 * @param message - What is wrong.
 * @param field - The failing field, if any.
 */
function invalid(message: string, field?: string): HttpError {
  return new HttpError(400, "validation_failed", message, field);
}

/**
 * Checks that a path parameter is a UUID.
 * @param value - Raw parameter.
 * @param name - Parameter name for the message.
 * @returns The UUID, lower-cased.
 * @throws {HttpError} `400 invalid_id`.
 */
export function requireUuidParam(value: string | undefined, name: string): string {
  if (value === undefined || !UUID_PATTERN.test(value)) throw new HttpError(400, "invalid_id", `${name} must be a UUID`);
  return value.toLowerCase();
}

/**
 * Reads a required, non-blank string field.
 * @param body - Request object.
 * @param field - Field name.
 */
function requireText(body: Record<string, unknown>, field: string): string {
  const value = body[field];
  if (typeof value !== "string" || value.trim() === "") throw invalid(`${field} must be a non-empty string`, field);
  return value;
}

/**
 * Validates the body of `POST /transform/fix`. Names are kept exactly as
 * sent (Postgres names are case-sensitive).
 * @param body - Parsed JSON.
 * @throws {HttpError} `400 validation_failed` naming the first bad field.
 */
export function parseFixRequest(body: unknown): FixTarget {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw invalid("Request body must be a JSON object");
  const object = body as Record<string, unknown>;
  const allowed = ["warehouseConnectionId", "schema", "table", "column"];
  const unknown = Object.keys(object).find((key) => !allowed.includes(key));
  if (unknown !== undefined) throw invalid(`Unknown field: ${unknown}`, unknown);
  const id = object.warehouseConnectionId;
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) throw invalid("warehouseConnectionId must be a UUID", "warehouseConnectionId");
  const target: FixTarget = { warehouseConnectionId: id.toLowerCase(), schema: requireText(object, "schema"), table: requireText(object, "table") };
  if (object.column !== undefined) target.column = requireText(object, "column");
  return target;
}

/**
 * Validates the `format` query parameter of the export.
 * @param value - Raw value.
 * @throws {HttpError} `400 validation_failed` with field `format`.
 */
export function parseExportFormat(value: string | null): ExportFormat {
  if (value === null || !(EXPORT_FORMATS as readonly string[]).includes(value)) {
    throw invalid(`format must be one of ${EXPORT_FORMATS.join(", ")}`, "format");
  }
  return value as ExportFormat;
}

/**
 * Reads the `draft` query parameter of the virtual endpoint (default true).
 * @param value - Raw value.
 * @throws {HttpError} `400 validation_failed` with field `draft`.
 */
export function parseIncludeDraft(value: string | null): boolean {
  if (value === null || value === "true") return true;
  if (value === "false") return false;
  throw invalid("draft must be true or false", "draft");
}
