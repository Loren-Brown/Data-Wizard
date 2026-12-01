/** Shared handler types. */
import type { AgentClient } from "../clients/agent-client.ts";
import type { DataQualityClient } from "../clients/data-quality-client.ts";
import type { UsersClient } from "../clients/users-client.ts";
import type { WarehouseClient } from "../clients/warehouse-client.ts";
import type { Fixer } from "../changes/fixer.ts";
import type { MacroDefinition } from "../prompts/macro-catalog.ts";
import type { TransformRepository } from "../storage/transform-repository.ts";

/** What a handler receives. */
export interface HandlerContext {
  /** Decoded path parameters. */
  params: Record<string, string>;
  request: Request;
  url: URL;
  fixer: Fixer;
  repository: TransformRepository;
  users: UsersClient;
  warehouse: WarehouseClient;
  dataQuality: DataQualityClient;
  agent: AgentClient;
  /** Macros by name. */
  macros: ReadonlyMap<string, MacroDefinition>;
  /** Current time. */
  now: () => Date;
  /** Logs unexpected problems (e.g. a stored template that no longer compiles). */
  logWarning: (message: string) => void;
}

/** What a handler returns; the router adds headers and serializes it. */
export interface HandlerResult {
  status: number;
  /** JSON body, or a FileDownload. */
  body?: unknown;
}

/** A route handler. Throw an HttpError to return an error response. */
export type Handler = (context: HandlerContext) => Promise<HandlerResult>;
