/**
 * Request validation: path parameters and JSON bodies. Every failure is an
 * HttpError naming the problem (and, for bodies, the field).
 */
import { HttpError } from "./http.ts";
import { PERSONAS, type OutputSchema, type Persona } from "./types.ts";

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

/** Most characters of a serialized `outputSchema`. */
export const MAX_OUTPUT_SCHEMA_CHARS = 32_000;

const SCHEMA_NAME_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** What `POST /agent/session` asks for. */
export interface SessionCreate {
  warehouseConnectionId: string;
  persona: Persona;
  outputSchema: OutputSchema | null;
}

/**
 * True for a plain object (not null or an array).
 * @param value - Any value.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validates the optional `outputSchema` of a session.
 * @param value - Raw field.
 * @param persona - The session's persona (only the Inspector takes a schema).
 * @throws {HttpError} `400 validation_failed` with field `outputSchema`.
 */
function parseOutputSchema(value: unknown, persona: Persona): OutputSchema | null {
  if (value === undefined) return null;
  const fail = (message: string): never => {
    throw new HttpError(400, "validation_failed", message, "outputSchema");
  };
  if (persona === "gandolf") fail('outputSchema is only allowed with persona "inspector" or "transformer"');
  if (!isRecord(value)) return fail("outputSchema must be an object with name and schema");
  const extra = Object.keys(value).find((key) => key !== "name" && key !== "schema");
  if (extra !== undefined) fail(`outputSchema has an unknown field: ${extra}`);
  if (typeof value.name !== "string" || !SCHEMA_NAME_PATTERN.test(value.name)) {
    fail("outputSchema.name must be 1-64 letters, digits, _ or -");
  }
  if (!isRecord(value.schema)) fail("outputSchema.schema must be a JSON Schema object");
  if (JSON.stringify(value).length > MAX_OUTPUT_SCHEMA_CHARS) {
    fail(`outputSchema must be at most ${String(MAX_OUTPUT_SCHEMA_CHARS)} characters`);
  }
  return { name: value.name as string, schema: value.schema as Record<string, unknown> };
}

/**
 * Validates the body of `POST /agent/session`.
 * @param body - Parsed JSON.
 * @returns The warehouse connection id (lower-cased), the persona (default
 *   `gandolf`), and the Inspector's output schema (or `null`).
 * @throws {HttpError} `400 validation_failed` naming the field.
 */
export function parseSessionCreate(body: unknown): SessionCreate {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new HttpError(400, "validation_failed", "Request body must be a JSON object");
  }
  const record = body as Record<string, unknown>;
  const unknownField = Object.keys(record).find((key) => !["warehouseConnectionId", "persona", "outputSchema"].includes(key));
  if (unknownField !== undefined) {
    throw new HttpError(400, "validation_failed", `Unknown field: ${unknownField}`, unknownField);
  }
  const id = record.warehouseConnectionId;
  if (!isUuid(id)) {
    throw new HttpError(400, "validation_failed", "warehouseConnectionId must be a UUID", "warehouseConnectionId");
  }
  const persona = record.persona ?? "gandolf";
  if (typeof persona !== "string" || !(PERSONAS as readonly string[]).includes(persona)) {
    throw new HttpError(400, "validation_failed", `persona must be one of ${PERSONAS.join(", ")}`, "persona");
  }
  return {
    warehouseConnectionId: id.toLowerCase(),
    persona: persona as Persona,
    outputSchema: parseOutputSchema(record.outputSchema, persona as Persona),
  };
}
