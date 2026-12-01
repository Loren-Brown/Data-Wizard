/** Shared handler types. */
import type { TransformClient } from "../clients/transform-client.ts";
import type { UsersClient } from "../clients/users-client.ts";
import type { WarehouseGateway } from "../gateway/warehouse-gateway.ts";

/** What a handler receives. */
export interface HandlerContext {
  /** Decoded path parameters, e.g. `{ userId }`. */
  params: Record<string, string>;
  request: Request;
  users: UsersClient;
  warehouses: WarehouseGateway;
  /** Virtual tables, for `view=virtual` requests. */
  transforms: TransformClient;
}

/** What a handler returns; the router adds headers and serializes it. */
export interface HandlerResult {
  status: number;
  body?: unknown;
}

/** A route handler. Throw an HttpError to return an error response. */
export type Handler = (context: HandlerContext) => Promise<HandlerResult>;
