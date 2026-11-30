/** Shared handler types. */
import type { UsersRepository } from "../storage/repository.ts";
import type { SecretBox } from "../secret-box.ts";

/** What a handler receives. */
export interface HandlerContext {
  /** Decoded path parameters, e.g. `{ userId }`. */
  params: Record<string, string>;
  request: Request;
  repository: UsersRepository;
  /** Encrypts and decrypts saved agent API keys. */
  secretBox: SecretBox;
}

/** What a handler returns; the router adds headers and serializes it. */
export interface HandlerResult {
  status: number;
  body?: unknown;
}

/** A route handler. Throw an HttpError to return an error response. */
export type Handler = (context: HandlerContext) => Promise<HandlerResult>;
