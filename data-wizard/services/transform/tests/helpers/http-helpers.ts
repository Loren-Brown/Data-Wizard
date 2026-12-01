/**
 * Unit-test harness: the app with fake users, warehouse, and data quality
 * clients, an in-memory repository, and the real agent client talking to a
 * fake agent service, called like an HTTP client (no server needed).
 */
import { createApp, type App } from "../../src/app.ts";
import { createFixer } from "../../src/changes/fixer.ts";
import { createHttpAgentClient } from "../../src/clients/agent-client.ts";
import type { FixLimits } from "../../src/config.ts";
import { MACROS, MACROS_BY_NAME } from "../../src/prompts/macro-catalog.ts";
import { startFakeAgent, type FakeAgent } from "./fake-agent.ts";
import {
  createFakeDataQualityClient,
  createFakeUsersClient,
  createFakeWarehouseClient,
  type FakeDataQualityClient,
  type FakeUsersClient,
  type FakeWarehouseClient,
} from "./fakes.ts";
import { createInMemoryTransformRepository, type InMemoryTransformRepository } from "./in-memory-transform-repository.ts";

/** Origin the test app allows. */
export const TEST_ORIGIN = "http://localhost:3000";

/** The fixed time of the test clock. */
export const NOW = new Date("2026-11-30T08:00:00.000Z");

/** A parsed response. */
export interface CallResult {
  status: number;
  headers: Headers;
  /** Parsed JSON, the raw text for non-JSON bodies, or `null` when empty. */
  body: unknown;
  bytes: Uint8Array;
}

/** A test service. */
export interface TestService {
  app: App;
  agent: FakeAgent;
  users: FakeUsersClient;
  warehouse: FakeWarehouseClient;
  dataQuality: FakeDataQualityClient;
  repository: InMemoryTransformRepository;
  infos: string[];
  warnings: string[];
  call: (method: string, path: string, body?: unknown) => Promise<CallResult>;
  stop: () => Promise<void>;
}

/**
 * Builds the service.
 * @param limits - Fix limits to override (defaults: 2 s timeout, 2 fix attempts).
 */
export function createTestService(limits: Partial<FixLimits> = {}): TestService {
  const agent = startFakeAgent();
  const users = createFakeUsersClient();
  const warehouse = createFakeWarehouseClient();
  const dataQuality = createFakeDataQualityClient();
  const repository = createInMemoryTransformRepository();
  const infos: string[] = [];
  const warnings: string[] = [];
  const agentClient = createHttpAgentClient({ baseUrl: agent.baseUrl, timeoutMs: 2000 });
  // The clock moves one second per call, so applied change sets are ordered.
  let ticks = 0;
  const now = (): Date => new Date(NOW.getTime() + (ticks += 1) * 1000);
  const fixer = createFixer({
    users,
    warehouse,
    dataQuality,
    agent: agentClient,
    repository,
    limits: {
      timeoutMs: limits.timeoutMs ?? 2000,
      fixAttempts: limits.fixAttempts ?? 2,
      sampleRows: limits.sampleRows ?? 20,
      sampleValueChars: limits.sampleValueChars ?? 60,
      checkRows: limits.checkRows ?? 100,
      maxSqlChars: limits.maxSqlChars ?? 20_000,
    },
    macros: MACROS,
    now,
    logInfo: (message) => infos.push(message),
  });
  const app = createApp({
    fixer,
    repository,
    users,
    warehouse,
    dataQuality,
    agent: agentClient,
    macros: MACROS_BY_NAME,
    corsOrigin: TEST_ORIGIN,
    now,
    onError: () => undefined,
    onWarning: (message) => warnings.push(message),
  });
  return {
    app,
    agent,
    users,
    warehouse,
    dataQuality,
    repository,
    infos,
    warnings,
    async call(method, path, body) {
      const init: RequestInit = { method, headers: { Origin: TEST_ORIGIN } };
      if (body !== undefined) {
        init.body = typeof body === "string" ? body : JSON.stringify(body);
        init.headers = { Origin: TEST_ORIGIN, "Content-Type": "application/json" };
      }
      const response = await app.handle(new Request(`http://test${path}`, init));
      const bytes = new Uint8Array(await response.arrayBuffer());
      const text = new TextDecoder().decode(bytes);
      let parsed: unknown = null;
      if (text !== "") {
        try {
          parsed = JSON.parse(text) as unknown;
        } catch {
          parsed = text;
        }
      }
      return { status: response.status, headers: response.headers, body: parsed, bytes };
    },
    stop: () => agent.stop(),
  };
}

/**
 * Reads `error.code` from an error body.
 * @param body - Parsed body.
 */
export function errorCode(body: unknown): string | undefined {
  return (body as { error?: { code?: string } } | null)?.error?.code;
}

/**
 * Reads `error.field` from an error body.
 * @param body - Parsed body.
 */
export function errorField(body: unknown): string | undefined {
  return (body as { error?: { field?: string } } | null)?.error?.field;
}
