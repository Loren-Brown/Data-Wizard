/**
 * Unit-test harness: the app with fake users and warehouse clients, an
 * in-memory repository, and the real agent client talking to a fake agent
 * service, called like an HTTP client (no server needed for this service).
 */
import { createHttpAgentClient } from "../../src/agent-client.ts";
import { createApp, type App } from "../../src/app.ts";
import { createEvaluator } from "../../src/evaluator.ts";
import { startFakeAgent, type FakeAgent } from "./fake-agent.ts";
import { createFakeUsersClient, createFakeWarehouseClient, type FakeUsersClient, type FakeWarehouseClient } from "./fakes.ts";
import { createInMemoryQualityRepository, type InMemoryQualityRepository } from "./in-memory-quality-repository.ts";

/** Origin the test app allows. */
export const TEST_ORIGIN = "http://localhost:3000";

/** A parsed response. */
export interface CallResult {
  status: number;
  body: unknown;
}

/** A test service. */
export interface TestService {
  app: App;
  agent: FakeAgent;
  users: FakeUsersClient;
  warehouse: FakeWarehouseClient;
  repository: InMemoryQualityRepository;
  warnings: string[];
  call: (method: string, path: string, body?: unknown) => Promise<CallResult>;
  stop: () => Promise<void>;
}

/**
 * Builds the service.
 * @param limits - Optional evaluation limits.
 * @param limits.timeoutMs - Total time per check (default 2000).
 * @param limits.fixAttempts - Fix-up re-prompts (default 2).
 * @param limits.maxColumns - Most columns per table check (default 5).
 */
export function createTestService(limits: { timeoutMs?: number; fixAttempts?: number; maxColumns?: number } = {}): TestService {
  const agent = startFakeAgent();
  const users = createFakeUsersClient();
  const warehouse = createFakeWarehouseClient();
  const repository = createInMemoryQualityRepository();
  const warnings: string[] = [];
  const agentClient = createHttpAgentClient({ baseUrl: agent.baseUrl, timeoutMs: 2000 });
  const evaluator = createEvaluator({
    users,
    warehouse,
    agent: agentClient,
    repository,
    limits: { timeoutMs: limits.timeoutMs ?? 2000, fixAttempts: limits.fixAttempts ?? 2, maxColumns: limits.maxColumns ?? 5 },
    now: () => new Date("2026-11-30T08:00:00.000Z"),
    logWarning: (message) => warnings.push(message),
  });
  const app = createApp({
    evaluator,
    repository,
    users,
    warehouse,
    agent: agentClient,
    corsOrigin: TEST_ORIGIN,
    onError: () => undefined,
  });
  return {
    app,
    agent,
    users,
    warehouse,
    repository,
    warnings,
    async call(method, path, body) {
      const init: RequestInit = { method, headers: { Origin: TEST_ORIGIN } };
      if (body !== undefined) {
        init.body = typeof body === "string" ? body : JSON.stringify(body);
        init.headers = { Origin: TEST_ORIGIN, "Content-Type": "application/json" };
      }
      const response = await app.handle(new Request(`http://test${path}`, init));
      const text = await response.text();
      return { status: response.status, body: text === "" ? null : (JSON.parse(text) as unknown) };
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
