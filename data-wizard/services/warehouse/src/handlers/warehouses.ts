/** GET /warehouse/{userId}. */
import { notFound } from "../http.ts";
import type { Warehouse } from "../types.ts";
import { requireUuidParam } from "../validation.ts";
import type { Handler } from "./types.ts";

/** Lists the user's warehouse connections without their addresses. */
export const listWarehouses: Handler = async ({ params, users }) => {
  const userId = requireUuidParam(params.userId, "userId");
  const connections = await users.listConnections(userId);
  if (connections === null) throw notFound("User");
  const warehouses: Warehouse[] = connections.map((connection) => ({
    warehouseConnectionId: connection.id,
    name: connection.name,
    environment: connection.environment,
  }));
  return { status: 200, body: { warehouses } };
};
