/** GET /warehouse/description/{warehouseConnectionId}. */
import type { WarehouseDescription } from "../types.ts";
import { requireUuidParam } from "../validation.ts";
import { loadPostgresConnection } from "./connection.ts";
import type { Handler } from "./types.ts";

/** Describes every readable schema, table, and column in the warehouse. */
export const describeWarehouse: Handler = async ({ params, users, warehouses }) => {
  const id = requireUuidParam(params.warehouseConnectionId, "warehouseConnectionId");
  const connection = await loadPostgresConnection(users, id);
  const description: WarehouseDescription = {
    warehouseConnectionId: connection.id,
    name: connection.name,
    environment: connection.environment,
    schemas: await warehouses.describe(connection.address),
  };
  return { status: 200, body: description };
};
