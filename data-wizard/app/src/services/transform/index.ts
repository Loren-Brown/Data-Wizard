/**
 * Transform service integration entry point: picks the mock or HTTP client.
 */
import type { AppConfig } from "../../config.ts";
import { createHttpTransformClient } from "./http-transform-client.ts";
import { createMockTransformClient, type MockTransformClient } from "./mock-transform-client.ts";
import type { TransformClient } from "./types.ts";

export type * from "./types.ts";
export { TransformServiceError } from "./errors.ts";

/**
 * Builds the TransformClient selected by configuration. The mock is returned
 * with its type, so the mock warehouse client can read its virtual tables.
 * @param config - App configuration.
 */
export function createTransformClient(config: AppConfig): TransformClient | MockTransformClient {
  return config.useMockServices ? createMockTransformClient() : createHttpTransformClient(config.transformServiceUrl);
}
