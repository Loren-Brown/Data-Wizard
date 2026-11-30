/**
 * Request validation: path parameters, the data request body, and warehouse
 * addresses. Every failure is an HttpError naming the problem (and, for
 * bodies, the field).
 */
import { HttpError } from "./http.ts";
import { DEFAULT_SAMPLE_LIMIT, MAX_SAMPLE_LIMIT, type SampleRequest } from "./types.ts";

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
  const allowed = ["warehouseConnectionId", "schema", "table", "sampleLimit"];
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
  return { warehouseConnectionId: id.toLowerCase(), schema, table, sampleLimit: limit };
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
