/** Shared handler types. */
import type { UsersRepository } from "../repository.ts";

/** What a handler receives. */
export interface HandlerContext {
  /** Decoded path parameters, e.g. `{ userId }`. */
  params: Record<string, string>;
  request: Request;
  repository: UsersRepository;
}

/** What a handler returns; the router adds headers and serializes it. */
export interface HandlerResult {
  status: number;
  body?: unknown;
}

/** A route handler. Throw an HttpError to return an error response. */
export type Handler = (context: HandlerContext) => Promise<HandlerResult>;
