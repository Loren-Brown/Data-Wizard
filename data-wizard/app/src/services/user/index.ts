/**
 * Users service integration entry point: picks the mock or HTTP client.
 */
import type { AppConfig } from "../../config.ts";
import { createHttpUserClient } from "./http-user-client.ts";
import { createMockUserClient } from "./mock-user-client.ts";
import type { UserClient } from "./types.ts";

export type * from "./types.ts";
export { UserServiceError } from "./http-user-client.ts";

/**
 * Builds the UserClient selected by configuration.
 * @param config - App configuration.
 * @returns The mock client when mocks are enabled, otherwise the HTTP client.
 */
export function createUserClient(config: AppConfig): UserClient {
  return config.useMockServices
    ? createMockUserClient()
    : createHttpUserClient(config.userServiceUrl);
}
