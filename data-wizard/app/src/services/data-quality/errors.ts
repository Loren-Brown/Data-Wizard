/** Error type shared by the data quality clients. */

/** Raised for any failed data quality call. */
export class DataQualityServiceError extends Error {
  /**
   * @param status - HTTP status, or `0` when the service could not be reached.
   * @param code - The service's error code (e.g. `agent_not_configured`), or `network_error`.
   * @param message - Human-readable message, safe to show.
   */
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "DataQualityServiceError";
  }
}
