/**
 * HTTP helpers: the error type and format, JSON responses, CORS headers, and
 * request body parsing.
 */

/** Error codes returned in `{ error: { code } }` (see openapi.yaml). */
export type ErrorCode =
  | "invalid_id"
  | "invalid_json"
  | "validation_failed"
  | "not_found"
  | "method_not_allowed"
  | "warehouse_not_supported"
  | "users_service_unavailable"
  | "warehouse_service_unavailable"
  | "agent_service_unavailable"
  | "agent_not_configured"
  | "agent_error"
  | "agent_output_invalid"
  | "evaluation_timeout"
  | "evaluation_in_progress"
  | "too_many_columns"
  | "internal_error";

/** An error that maps directly to an HTTP error response. */
export class HttpError extends Error {
  /**
   * @param status - HTTP status code.
   * @param code - Machine-readable error code.
   * @param message - Human-readable message (safe to show to callers).
   * @param field - For validation errors, the request field that failed.
   */
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/**
 * Builds the `404 not_found` error for a missing resource.
 * @param what - Resource name, e.g. "User".
 */
export function notFound(what: string): HttpError {
  return new HttpError(404, "not_found", `${what} not found`);
}

/** Methods the routes accept from the browser. */
const CORS_METHODS = "GET, POST, OPTIONS";

/**
 * CORS headers allowing the configured browser origin.
 * @param origin - Allowed origin, e.g. `http://localhost:3000`.
 */
export function corsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": CORS_METHODS,
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

/**
 * Builds a response. A `204` has no body; anything else is JSON.
 * @param status - HTTP status code.
 * @param body - Value to serialize (ignored for 204).
 * @param headers - Headers to include (CORS and any extras).
 */
export function respond(status: number, body: unknown, headers: Record<string, string>): Response {
  if (status === 204) return new Response(null, { status, headers });
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
  });
}

/**
 * Serializes an HttpError into the standard error body.
 * @param error - The error.
 */
export function errorBody(error: HttpError): { error: { code: ErrorCode; message: string; field?: string } } {
  return {
    error: {
      code: error.code,
      message: error.message,
      ...(error.field === undefined ? {} : { field: error.field }),
    },
  };
}

/**
 * Parses a request body as JSON.
 * @param request - Incoming request.
 * @throws {HttpError} `400 invalid_json` when the body is empty or not JSON.
 */
export async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpError(400, "invalid_json", "Request body must be valid JSON");
  }
}
