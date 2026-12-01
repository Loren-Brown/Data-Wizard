/** GET /warehouse/description/{warehouseConnectionId}?view=original|virtual. */
import type { WarehouseDescription } from "../types.ts";
import { parseView, requireUuidParam } from "../validation.ts";
import { overlayVirtualTables } from "../virtual/overlay.ts";
import { loadPostgresConnection } from "./connection.ts";
import type { Handler } from "./types.ts";

/**
 * Describes every readable schema, table, and column in the warehouse. With
 * `view=virtual`, the transform service's virtual tables are laid over it.
 */
export const describeWarehouse: Handler = async ({ params, request, users, warehouses, transforms }) => {
  const id = requireUuidParam(params.warehouseConnectionId, "warehouseConnectionId");
  const view = parseView(new URL(request.url).searchParams.get("view"));
  const connection = await loadPostgresConnection(users, id);
  // The two reads don't depend on each other.
  const [schemas, virtualTables] = await Promise.all([
    warehouses.describe(connection.address),
    view === "virtual" ? transforms.getVirtual(connection.id) : Promise.resolve(null),
  ]);
  const description: WarehouseDescription = {
    warehouseConnectionId: connection.id,
    name: connection.name,
    environment: connection.environment,
    schemas: virtualTables === null ? schemas : overlayVirtualTables(schemas, virtualTables),
  };
  return { status: 200, body: description };
};
