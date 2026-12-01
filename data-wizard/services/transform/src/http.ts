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
  | "data_quality_service_unavailable"
  | "agent_service_unavailable"
  | "agent_not_configured"
  | "agent_error"
  | "transform_invalid"
  | "fix_timeout"
  | "fix_in_progress"
  | "draft_pending"
  | "no_draft"
  | "no_issues"
  | "nothing_to_roll_back"
  | "nothing_to_export"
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
const CORS_METHODS = "GET, POST, DELETE, OPTIONS";

/**
 * CORS headers allowing the configured browser origin.
 * @param origin - Allowed origin, e.g. `http://localhost:3000`.
 */
export function corsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": CORS_METHODS,
    "Access-Control-Allow-Headers": "Content-Type",
    // Lets the browser read the export's file name.
    "Access-Control-Expose-Headers": "Content-Disposition",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

/**
 * Builds a response. A `204` has no body, a {@link FileDownload} is sent as
 * an attachment, and anything else is JSON.
 * @param status - HTTP status code.
 * @param body - Value to serialize (ignored for 204).
 * @param headers - Headers to include (CORS and any extras).
 */
export function respond(status: number, body: unknown, headers: Record<string, string>): Response {
  if (status === 204) return new Response(null, { status, headers });
  if (body instanceof FileDownload) {
    return new Response(body.content, {
      status,
      headers: {
        ...headers,
        "Content-Type": body.contentType,
        "Content-Disposition": `attachment; filename="${body.fileName}"`,
      },
    });
  }
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
  });
}

/** A handler result body sent as a file download instead of JSON. */
export class FileDownload {
  /**
   * @param fileName - Suggested file name (letters, digits, `.`, `_`, `-`).
   * @param contentType - Media type.
   * @param content - File contents.
   */
  constructor(
    readonly fileName: string,
    readonly contentType: string,
    readonly content: string | Uint8Array<ArrayBuffer>,
  ) {}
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
