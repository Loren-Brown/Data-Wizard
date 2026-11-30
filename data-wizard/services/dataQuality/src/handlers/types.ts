/** Shared handler types. */
import type { AgentClient } from "../clients/agent-client.ts";
import type { Evaluator } from "../evaluation/evaluator.ts";
import type { QualityRepository } from "../storage/quality-repository.ts";
import type { UsersClient } from "../clients/users-client.ts";
import type { WarehouseClient } from "../clients/warehouse-client.ts";

/** What a handler receives. */
export interface HandlerContext {
  /** Decoded path parameters. */
  params: Record<string, string>;
  request: Request;
  url: URL;
  evaluator: Evaluator;
  repository: QualityRepository;
  users: UsersClient;
  warehouse: WarehouseClient;
  agent: AgentClient;
}

/** What a handler returns; the router adds headers and serializes it. */
export interface HandlerResult {
  status: number;
  body?: unknown;
}

/** A route handler. Throw an HttpError to return an error response. */
export type Handler = (context: HandlerContext) => Promise<HandlerResult>;
