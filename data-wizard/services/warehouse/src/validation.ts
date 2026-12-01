/**
 * Request validation: path parameters, the data request body, and warehouse
 * addresses. Every failure is an HttpError naming the problem (and, for
 * bodies, the field).
 */
import { HttpError } from "./http.ts";
import {
  DEFAULT_SAMPLE_LIMIT,
  DEFAULT_TRIAL_ROWS,
  MAX_CHECK_QUERIES,
  MAX_CHECK_SQL_CHARS,
  MAX_SAMPLE_LIMIT,
  VIEWS,
  type CheckQuery,
  type CheckRequest,
  type SampleRequest,
  type View,
} from "./types.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** URI schemes the service can connect to. */
const POSTGRES_PROTOCOLS = new Set(["postgres:", "postgresql:"]);

/**
 * Checks that a path parameter is a UUID.
 * @param value - Raw parameter.
 * @param name - Parameter name for the message.
 * @returns The UUID, lower-cased.
 * @throws {HttpError} `400 invalid_id`.
 */
export function requireUuidParam(value: string | undefined, name: string): string {
  if (value === undefined || !UUID_PATTERN.test(value)) {
    throw new HttpError(400, "invalid_id", `${name} must be a UUID`);
  }
  return value.toLowerCase();
}

/**
 * Builds a `400 validation_failed` error.
 * @param message - What is wrong.
 * @param field - The failing field, if any.
 */
function invalid(message: string, field?: string): HttpError {
  return new HttpError(400, "validation_failed", message, field);
}

/**
 * Reads a required, non-blank string field.
 * @param body - Request object.
 * @param field - Field name.
 */
function requireText(body: Record<string, unknown>, field: string): string {
  const value = body[field];
  if (typeof value !== "string" || value.trim() === "") {
    throw invalid(`${field} must be a non-empty string`, field);
  }
  return value;
}

/**
 * Validates a `view` value (query parameter or body field).
 * @param value - Raw value; `undefined` or `null` means the default, `original`.
 * @throws {HttpError} `400 validation_failed` with field `view`.
 */
export function parseView(value: unknown): View {
  if (value === undefined || value === null) return "original";
  if (typeof value !== "string" || !(VIEWS as readonly string[]).includes(value)) {
    throw invalid(`view must be one of ${VIEWS.join(", ")}`, "view");
  }
  return value as View;
}

/**
 * Validates the body of `POST /warehouse/data`.
 * `schema` and `table` are kept exactly as sent (Postgres names are case
 * sensitive); the gateway checks them against the catalog.
 * @param body - Parsed JSON.
 * @throws {HttpError} `400 validation_failed` naming the first bad field.
 */
export function parseSampleRequest(body: unknown): SampleRequest {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw invalid("Request body must be a JSON object");
  }
  const object = body as Record<string, unknown>;
  const allowed = ["warehouseConnectionId", "schema", "table", "sampleLimit", "view"];
  const unknown = Object.keys(object).find((key) => !allowed.includes(key));
  if (unknown !== undefined) throw invalid(`Unknown field: ${unknown}`, unknown);

  const id = object.warehouseConnectionId;
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) {
    throw invalid("warehouseConnectionId must be a UUID", "warehouseConnectionId");
  }
  const schema = requireText(object, "schema");
  const table = requireText(object, "table");

  const limit = object.sampleLimit ?? DEFAULT_SAMPLE_LIMIT;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > MAX_SAMPLE_LIMIT) {
    throw invalid(`sampleLimit must be a whole number from 1 to ${String(MAX_SAMPLE_LIMIT)}`, "sampleLimit");
  }
  return { warehouseConnectionId: id.toLowerCase(), schema, table, sampleLimit: limit, view: parseView(object.view) };
}

/**
 * Validates one query of a check request.
 * @param value - Raw entry.
 * @param index - Its position, for the message.
 * @throws {HttpError} `400 validation_failed` with field `queries`.
 */
function parseCheckQuery(value: unknown, index: number): CheckQuery {
  const where = `queries[${String(index)}]`;
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw invalid(`${where} must be an object`, "queries");
  const { name, sql } = value as Record<string, unknown>;
  if (typeof name !== "string" || name.trim() === "") throw invalid(`${where}.name must be a non-empty string`, "queries");
  if (typeof sql !== "string" || sql.trim() === "") throw invalid(`${where}.sql must be a non-empty string`, "queries");
  if (sql.length > MAX_CHECK_SQL_CHARS) {
    throw invalid(`${where}.sql must be at most ${String(MAX_CHECK_SQL_CHARS)} characters`, "queries");
  }
  return { name, sql };
}

/**
 * Validates the body of `POST /warehouse/virtual/check`.
 * @param body - Parsed JSON.
 * @throws {HttpError} `400 validation_failed` naming the first bad field.
 */
export function parseCheckRequest(body: unknown): CheckRequest {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw invalid("Request body must be a JSON object");
  }
  const object = body as Record<string, unknown>;
  const allowed = ["warehouseConnectionId", "queries", "trialRows"];
  const unknown = Object.keys(object).find((key) => !allowed.includes(key));
  if (unknown !== undefined) throw invalid(`Unknown field: ${unknown}`, unknown);

  const id = object.warehouseConnectionId;
  if (typeof id !== "string" || !UUID_PATTERN.test(id)) {
    throw invalid("warehouseConnectionId must be a UUID", "warehouseConnectionId");
  }
  const raw = object.queries;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_CHECK_QUERIES) {
    throw invalid(`queries must be a list of 1 to ${String(MAX_CHECK_QUERIES)} queries`, "queries");
  }
  const queries = raw.map(parseCheckQuery);
  if (new Set(queries.map((query) => query.name)).size !== queries.length) {
    throw invalid("Every query needs a different name", "queries");
  }
  const trialRows = object.trialRows ?? DEFAULT_TRIAL_ROWS;
  if (typeof trialRows !== "number" || !Number.isInteger(trialRows) || trialRows < 1 || trialRows > MAX_SAMPLE_LIMIT) {
    throw invalid(`trialRows must be a whole number from 1 to ${String(MAX_SAMPLE_LIMIT)}`, "trialRows");
  }
  return { warehouseConnectionId: id.toLowerCase(), queries, trialRows };
}

/**
 * Checks that a connection address is a Postgres URI this service can use.
 * @param address - The connection's stored address.
 * @throws {HttpError} `422 warehouse_not_supported`. The message never
 *   contains the address, which may hold credentials.
 */
export function requirePostgresAddress(address: string): void {
  let protocol: string;
  try {
    protocol = new URL(address.trim()).protocol;
  } catch {
    protocol = "";
  }
  if (!POSTGRES_PROTOCOLS.has(protocol)) {
    throw new HttpError(
      422,
      "warehouse_not_supported",
      "Only Postgres warehouses (postgres:// or postgresql:// addresses) are supported",
    );
  }
}
