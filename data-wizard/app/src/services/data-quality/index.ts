/**
 * Data quality service integration entry point: picks the mock or HTTP client.
 */
import type { AppConfig } from "../../config.ts";
import { createHttpDataQualityClient } from "./http-data-quality-client.ts";
import { createMockDataQualityClient } from "./mock-data-quality-client.ts";
import type { DataQualityClient } from "./types.ts";

export type * from "./types.ts";
export { DataQualityServiceError } from "./errors.ts";

/**
 * Builds the DataQualityClient selected by configuration.
 * @param config - App configuration.
 */
export function createDataQualityClient(config: AppConfig): DataQualityClient {
  return config.useMockServices ? createMockDataQualityClient() : createHttpDataQualityClient(config.dataQualityServiceUrl);
}
