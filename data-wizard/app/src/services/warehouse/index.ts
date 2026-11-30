/**
 * Warehouse service integration entry point: picks the mock or HTTP client.
 */
import type { AppConfig } from "../../config.ts";
import { createHttpWarehouseClient } from "./http-warehouse-client.ts";
import { createMockWarehouseClient } from "./mock-warehouse-client.ts";
import type { WarehouseClient } from "./types.ts";

export type * from "./types.ts";
export { WarehouseServiceError } from "./http-warehouse-client.ts";

/**
 * Builds the WarehouseClient selected by configuration.
 * @param config - App configuration.
 * @returns The mock client when mocks are enabled, otherwise the HTTP client.
 */
export function createWarehouseClient(config: AppConfig): WarehouseClient {
  return config.useMockServices
    ? createMockWarehouseClient()
    : createHttpWarehouseClient(config.warehouseServiceUrl);
}
