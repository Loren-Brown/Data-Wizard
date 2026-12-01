/** Error type shared by the transform clients. */

/** Raised for any failed transform call. */
export class TransformServiceError extends Error {
  /**
   * @param status - HTTP status, or `0` when the service could not be reached.
   * @param code - The service's error code (e.g. `draft_pending`), or `network_error`.
   * @param message - Human-readable message, safe to show.
   */
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "TransformServiceError";
  }
}
