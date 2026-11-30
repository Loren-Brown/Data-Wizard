/**
 * Request validation: path parameters and JSON bodies. Every failure is an
 * HttpError naming the problem (and, for bodies, the field).
 */
import { HttpError } from "./http.ts";
import {
  ENVIRONMENTS,
  type AgentSettingsUpdate,
  type ConnectionCreate,
  type ConnectionFields,
  type Environment,
  type PreferencesUpdate,
} from "./types.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Model IDs: OpenAI and OpenRouter style, e.g. `gpt-5` or `openai/gpt-5.1:latest`. */
const MODEL_PATTERN = /^[A-Za-z0-9._:/-]+$/;
const MODEL_MAX_LENGTH = 100;
const API_KEY_MAX_LENGTH = 512;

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
 * Checks that a path parameter looks like an email.
 * @param value - Decoded parameter.
 * @returns The email with surrounding whitespace removed.
 * @throws {HttpError} `400 invalid_email`.
 */
export function requireEmailParam(value: string | undefined): string {
  const email = value?.trim() ?? "";
  if (!EMAIL_PATTERN.test(email)) {
    throw new HttpError(400, "invalid_email", "email must be an email address");
  }
  return email;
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
 * Narrows a JSON value to a plain object.
 * @param body - Parsed JSON.
 * @throws {HttpError} When the body is not a JSON object.
 */
function requireObject(body: unknown): Record<string, unknown> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw invalid("Request body must be a JSON object");
  }
  return body as Record<string, unknown>;
}

/**
 * Rejects keys outside an allowed set.
 * @param body - Request object.
 * @param allowed - Allowed keys.
 * @throws {HttpError} Naming the first unknown field.
 */
function rejectUnknownFields(body: Record<string, unknown>, allowed: readonly string[]): void {
  const unknown = Object.keys(body).find((key) => !allowed.includes(key));
  if (unknown !== undefined) throw invalid(`Unknown field: ${unknown}`, unknown);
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
 * Validates the body of `POST /users/app-preferences/{userId}`.
 * @param body - Parsed JSON.
 * @returns The fields to update (at least one).
 */
export function parsePreferencesUpdate(body: unknown): PreferencesUpdate {
  const object = requireObject(body);
  rejectUnknownFields(object, ["darkMode", "devMode"]);
  const update: PreferencesUpdate = {};
  for (const field of ["darkMode", "devMode"] as const) {
    const value = object[field];
    if (value === undefined) continue;
    if (typeof value !== "boolean") throw invalid(`${field} must be true or false`, field);
    update[field] = value;
  }
  if (Object.keys(update).length === 0) throw invalid("Provide darkMode and/or devMode");
  return update;
}

/**
 * Validates the editable connection fields.
 * @param object - Request object.
 */
function parseFields(object: Record<string, unknown>): ConnectionFields {
  const name = requireText(object, "name");
  const environment = object.environment;
  if (typeof environment !== "string" || !(ENVIRONMENTS as readonly string[]).includes(environment)) {
    throw invalid(`environment must be one of ${ENVIRONMENTS.join(", ")}`, "environment");
  }
  const address = requireText(object, "address");
  return { name: name.trim(), environment: environment as Environment, address: address.trim() };
}

/**
 * Validates the body of `PUT /users/connection/{connectionId}`.
 * @param body - Parsed JSON.
 */
export function parseConnectionUpdate(body: unknown): ConnectionFields {
  const object = requireObject(body);
  const fields = parseFields(object);
  rejectUnknownFields(object, ["name", "environment", "address"]);
  return fields;
}

/**
 * Validates the body of `POST /users/connection`.
 * @param body - Parsed JSON.
 */
export function parseConnectionCreate(body: unknown): ConnectionCreate {
  const object = requireObject(body);
  const userId = object.userId;
  if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) {
    throw invalid("userId must be a UUID", "userId");
  }
  const fields = parseFields(object);
  rejectUnknownFields(object, ["userId", "name", "environment", "address"]);
  return { userId: userId.toLowerCase(), ...fields };
}

/**
 * Validates the body of `PUT /users/agent-settings/{userId}`. Surrounding
 * whitespace is trimmed from both fields.
 * @param body - Parsed JSON.
 * @returns The model and, when given, the new API key.
 */
export function parseAgentSettingsUpdate(body: unknown): AgentSettingsUpdate {
  const object = requireObject(body);
  rejectUnknownFields(object, ["model", "apiKey"]);

  const rawModel = object.model;
  const model = typeof rawModel === "string" ? rawModel.trim() : "";
  if (model === "" || model.length > MODEL_MAX_LENGTH || !MODEL_PATTERN.test(model)) {
    throw invalid(
      `model must be 1-${String(MODEL_MAX_LENGTH)} characters of letters, digits, and . _ : / -`,
      "model",
    );
  }

  const rawKey = object.apiKey;
  if (rawKey === undefined) return { model };
  const apiKey = typeof rawKey === "string" ? rawKey.trim() : "";
  if (apiKey === "" || apiKey.length > API_KEY_MAX_LENGTH || /\s/.test(apiKey)) {
    throw invalid(`apiKey must be 1-${String(API_KEY_MAX_LENGTH)} characters with no spaces`, "apiKey");
  }
  return { model, apiKey };
}
