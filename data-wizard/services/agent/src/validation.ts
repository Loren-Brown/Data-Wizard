/**
 * Request validation: path parameters and JSON bodies. Every failure is an
 * HttpError naming the problem (and, for bodies, the field).
 */
import { HttpError } from "./http.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Checks that a value is a UUID.
 * @param value - Raw value.
 */
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/**
 * Checks that a path parameter is a UUID.
 * @param value - Raw parameter.
 * @param name - Parameter name for the message.
 * @returns The UUID, lower-cased.
 * @throws {HttpError} `400 invalid_id`.
 */
export function requireUuidParam(value: string | undefined, name: string): string {
  if (!isUuid(value)) throw new HttpError(400, "invalid_id", `${name} must be a UUID`);
  return value.toLowerCase();
}

/**
 * Validates the body of `POST /agent/session`.
 * @param body - Parsed JSON.
 * @returns The warehouse connection id, lower-cased.
 * @throws {HttpError} `400 validation_failed` naming the field.
 */
export function parseSessionCreate(body: unknown): { warehouseConnectionId: string } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new HttpError(400, "validation_failed", "Request body must be a JSON object");
  }
  const record = body as Record<string, unknown>;
  const unknownField = Object.keys(record).find((key) => key !== "warehouseConnectionId");
  if (unknownField !== undefined) {
    throw new HttpError(400, "validation_failed", `Unknown field: ${unknownField}`, unknownField);
  }
  const id = record.warehouseConnectionId;
  if (!isUuid(id)) {
    throw new HttpError(400, "validation_failed", "warehouseConnectionId must be a UUID", "warehouseConnectionId");
  }
  return { warehouseConnectionId: id.toLowerCase() };
}
