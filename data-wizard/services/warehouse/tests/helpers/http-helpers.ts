/**
 * Unit-test helpers: build the app around the fakes and call it like an HTTP
 * client, without starting a server.
 */
import { createApp, type App } from "../../src/app.ts";
import {
  createFakeGateway,
  createFakeTransformClient,
  createFakeUsersClient,
  type FakeTransformClient,
  type FakeUsersClient,
  type FakeWarehouseGateway,
} from "./fakes.ts";

/** Origin the test app allows. */
export const TEST_ORIGIN = "http://localhost:3000";

/** A parsed response. */
export interface CallResult {
  status: number;
  headers: Headers;
  /** Parsed JSON body, or `null` for an empty body. */
  body: unknown;
}

/** An app wired to fresh fakes. */
export interface TestApp {
  app: App;
  users: FakeUsersClient;
  warehouses: FakeWarehouseGateway;
  transforms: FakeTransformClient;
  /** Unexpected errors the app logged. */
  logged: unknown[];
  /**
   * Sends a request to the app.
   * @param method - HTTP method.
   * @param path - Path and query, e.g. `/warehouse/health`.
   * @param body - Value to send as JSON, or a raw string sent as-is.
   */
  call: (method: string, path: string, body?: unknown) => Promise<CallResult>;
}

/** Creates an app around a fresh fake users client, gateway, and transform client. */
export function createTestApp(): TestApp {
  const users = createFakeUsersClient();
  const warehouses = createFakeGateway();
  const transforms = createFakeTransformClient();
  const logged: unknown[] = [];
  const app = createApp({
    users,
    warehouses,
    transforms,
    corsOrigin: TEST_ORIGIN,
    onError: (error) => logged.push(error),
  });
  return {
    app,
    users,
    warehouses,
    transforms,
    logged,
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

/**
 * Reads `body.error.field` from an error response.
 * @param body - Parsed response body.
 */
export function errorField(body: unknown): string | undefined {
  return (body as { error?: { field?: string } } | null)?.error?.field;
}
