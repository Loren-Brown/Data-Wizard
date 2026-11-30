/**
 * Unit-test helpers: build the app around an in-memory repository and call it
 * like an HTTP client, without starting a server.
 */
import { createApp, type App } from "../../src/app.ts";
import { createSecretBox } from "../../src/secret-box.ts";
import { createInMemoryRepository, type InMemoryRepository } from "./in-memory-repository.ts";

/** Encryption key the test app uses for agent API keys (32 bytes of 0x01). */
export const TEST_ENCRYPTION_KEY = new Uint8Array(32).fill(1);

/** Origin the test app allows. */
export const TEST_ORIGIN = "http://localhost:3000";

/** A parsed response. */
export interface CallResult {
  status: number;
  headers: Headers;
  /** Parsed JSON body, or `null` for an empty body. */
  body: unknown;
}

/** An app wired to a fresh in-memory repository. */
export interface TestApp {
  app: App;
  repository: InMemoryRepository;
  /**
   * Sends a request to the app.
   * @param method - HTTP method.
   * @param path - Path and query, e.g. `/users/health`.
   * @param body - Value to send as JSON, or a raw string sent as-is.
   */
  call: (method: string, path: string, body?: unknown) => Promise<CallResult>;
}

/** Creates an app around a fresh in-memory repository. */
export function createTestApp(): TestApp {
  const repository = createInMemoryRepository();
  // Unexpected errors are asserted on directly, so keep test output quiet.
  const app = createApp({
    repository,
    secretBox: createSecretBox(TEST_ENCRYPTION_KEY),
    corsOrigin: TEST_ORIGIN,
    onError: () => undefined,
  });
  return {
    app,
    repository,
    async call(method, path, body) {
      const headers: Record<string, string> = { Origin: TEST_ORIGIN };
      const init: RequestInit = { method, headers };
      if (body !== undefined) {
        init.body = typeof body === "string" ? body : JSON.stringify(body);
        headers["Content-Type"] = "application/json";
      }
      const response = await app.handle(new Request(`http://test${path}`, init));
      const text = await response.text();
      return {
        status: response.status,
        headers: response.headers,
        body: text === "" ? null : (JSON.parse(text) as unknown),
      };
    },
  };
}

/**
 * Reads `body.error.code` from an error response.
 * @param body - Parsed response body.
 */
export function errorCode(body: unknown): string | undefined {
  return (body as { error?: { code?: string } } | null)?.error?.code;
}
