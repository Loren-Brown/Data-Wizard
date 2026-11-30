/**
 * Request validation: path parameters, query parameters, and JSON bodies.
 * Every failure is an HttpError naming the problem (and the field).
 */
import { HttpError } from "./http.ts";
import type { EvaluationTarget } from "./types.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Longest schema, table, or column name accepted (Postgres's limit is 63 bytes). */
const NAME_MAX_LENGTH = 128;

/**
 * Builds a `400 validation_failed` error.
 * @param message - What is wrong.
 * @param field - The failing field.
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
 * Reads a required identifier field (schema, table, or column name).
 * Names are matched exactly, so case and spaces are kept.
 * @param record - Request object.
 * @param field - Field name.
 */
function requireName(record: Record<string, unknown>, field: string): string {
  const value = record[field];
  if (typeof value !== "string" || value === "" || value.length > NAME_MAX_LENGTH) {
    throw invalid(`${field} must be a non-empty string of at most ${String(NAME_MAX_LENGTH)} characters`, field);
  }
  return value;
}

/**
 * Validates an evaluate request body.
 * @param body - Parsed JSON.
 * @param withColumn - True for `evaluate/column` (a `column` is required).
 * @throws {HttpError} `400 validation_failed` naming the field.
 */
export function parseEvaluationTarget(body: unknown, withColumn: boolean): EvaluationTarget {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw invalid("Request body must be a JSON object");
  }
  const record = body as Record<string, unknown>;
  const allowed = withColumn
    ? ["warehouseConnectionId", "schema", "table", "column"]
    : ["warehouseConnectionId", "schema", "table"];
  const unknownField = Object.keys(record).find((key) => !allowed.includes(key));
  if (unknownField !== undefined) throw invalid(`Unknown field: ${unknownField}`, unknownField);

  const id = record.warehouseConnectionId;
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) {
    throw invalid("warehouseConnectionId must be a UUID", "warehouseConnectionId");
  }
  const target: EvaluationTarget = {
    warehouseConnectionId: id.toLowerCase(),
    schema: requireName(record, "schema"),
    table: requireName(record, "table"),
  };
  if (withColumn) target.column = requireName(record, "column");
  return target;
}

/** Filters for `GET /data-quality/results/{warehouseConnectionId}`. */
export interface ResultsQuery {
  schema?: string;
  table?: string;
  includeStale: boolean;
}

/**
 * Validates the results query string.
 * @param params - URL search parameters.
 * @throws {HttpError} `400 validation_failed` (e.g. `table` without `schema`).
 */
export function parseResultsQuery(params: URLSearchParams): ResultsQuery {
  const schema = params.get("schema") ?? undefined;
  const table = params.get("table") ?? undefined;
  if (table !== undefined && schema === undefined) throw invalid("table needs schema", "schema");
  const includeStale = params.get("includeStale");
  if (includeStale !== null && includeStale !== "true" && includeStale !== "false") {
    throw invalid("includeStale must be true or false", "includeStale");
  }
  const query: ResultsQuery = { includeStale: includeStale === "true" };
  if (schema !== undefined) query.schema = schema;
  if (table !== undefined) query.table = table;
  return query;
}
