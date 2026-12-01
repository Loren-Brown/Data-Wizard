/**
 * Shared test helpers: provider wrappers, a memory router, viewport control,
 * and a spy-able user client.
 */
import type { ReactElement } from "react";
import { act, render, type RenderResult } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, type RouteObject } from "react-router";
import { AppProviders } from "../../src/AppProviders.tsx";
import { routes } from "../../src/router.tsx";
import { SESSION_STORAGE_KEY } from "../../src/state/session-storage.ts";
import {
  ANALYST_SEED,
  createMockUserClient,
  ENGINEER_SEED,
  LOREN_SEED,
  type SeedUser,
} from "../../src/services/user/mock-user-client.ts";
import type { UserClient } from "../../src/services/user/types.ts";
import { createMockWarehouseClient } from "../../src/services/warehouse/mock-warehouse-client.ts";
import { createMockAgentClient } from "../../src/services/agent/mock-agent-client.ts";
import type { AgentClient } from "../../src/services/agent/types.ts";
import { createMockDataQualityClient } from "../../src/services/data-quality/mock-data-quality-client.ts";
import type { DataQualityClient } from "../../src/services/data-quality/types.ts";
import type { WarehouseClient } from "../../src/services/warehouse/types.ts";
import {
  createMockTransformClient,
  isMockTransformClient,
  type MockTransformClient,
} from "../../src/services/transform/mock-transform-client.ts";
import type { ExportFile, TransformClient } from "../../src/services/transform/types.ts";

/** Seed user with dev mode off. */
export const ANALYST: SeedUser = ANALYST_SEED;
/** Seed user with dev mode on. */
export const ENGINEER: SeedUser = ENGINEER_SEED;
/** The database's default user (dark mode on, dev mode off). */
export const LOREN: SeedUser = LOREN_SEED;

/** Options for {@link renderApp} and {@link renderWithProviders}. */
export interface RenderOptions {
  /** Starting URL. Defaults to `/`. */
  route?: string;
  /** User to restore as signed in. Omit to start signed out. */
  signedInAs?: SeedUser;
  /** Client to inject. Defaults to a fresh mock client. */
  client?: UserClient;
  /** Warehouse client to inject. Defaults to a fresh mock client. */
  warehouseClient?: WarehouseClient;
  /** Agent client to inject. Defaults to a fresh mock client. */
  agentClient?: AgentClient;
  /** Data quality client to inject. Defaults to a fresh mock client. */
  dataQualityClient?: DataQualityClient;
  /**
   * Transform client to inject. Defaults to a fresh mock client, whose virtual
   * tables the default mock warehouse client serves.
   */
  transformClient?: TransformClient | MockTransformClient;
  /** Receives exported files instead of a browser download. */
  download?: (file: ExportFile) => void;
}

/** Result of a render helper, including the router for location checks. */
export interface AppRenderResult extends RenderResult {
  router: ReturnType<typeof createMemoryRouter>;
  client: UserClient;
  warehouseClient: WarehouseClient;
  agentClient: AgentClient;
  dataQualityClient: DataQualityClient;
  transformClient: TransformClient;
}

/**
 * Renders the full app route table inside all providers.
 * @param options - Starting route, signed-in user, and client.
 * @returns Testing Library result plus the memory router and client.
 */
export function renderApp(options: RenderOptions = {}): AppRenderResult {
  return renderRoutes(routes, options);
}

/**
 * Renders a single element at every path, inside all providers.
 * Useful for testing a component that uses router hooks.
 * @param element - Element under test.
 * @param options - Starting route, signed-in user, and client.
 * @returns Testing Library result plus the memory router and client.
 */
export function renderWithProviders(
  element: ReactElement,
  options: RenderOptions = {},
): AppRenderResult {
  return renderRoutes([{ path: "*", element }], options);
}

/**
 * Shared implementation for the render helpers.
 * @param routeTable - Routes to mount in a memory router.
 * @param options - Starting route, signed-in user, and client.
 * @returns Testing Library result plus the memory router and client.
 */
function renderRoutes(routeTable: RouteObject[], options: RenderOptions): AppRenderResult {
  const client = options.client ?? createMockUserClient();
  const transformClient = options.transformClient ?? createMockTransformClient();
  const warehouseClient =
    options.warehouseClient ??
    createMockWarehouseClient(undefined, isMockTransformClient(transformClient) ? transformClient.virtualTablesFor : undefined);
  const agentClient = options.agentClient ?? createMockAgentClient();
  const dataQualityClient = options.dataQualityClient ?? createMockDataQualityClient();
  if (options.signedInAs) {
    window.localStorage.setItem(SESSION_STORAGE_KEY, options.signedInAs.email);
  }
  const router = createMemoryRouter(routeTable, {
    initialEntries: [options.route ?? "/"],
  });
  const result = render(
    <AppProviders
      client={client}
      warehouseClient={warehouseClient}
      agentClient={agentClient}
      dataQualityClient={dataQualityClient}
      transformClient={transformClient}
      motion={false}
      {...(options.download ? { download: options.download } : {})}
    >
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { ...result, router, client, warehouseClient, agentClient, dataQualityClient, transformClient };
}

/**
 * Resizes the happy-dom window, which Ant Design's breakpoint hook observes.
 * @param width - New viewport width in pixels.
 */
export function setViewportWidth(width: number): void {
  act(() => {
    window.happyDOM.setViewport({ width, height: 800 });
  });
}

/** Width below Ant Design's `md` breakpoint (768px). */
export const MOBILE_WIDTH = 500;

/**
 * Awaits a promise expected to reject and returns the rejection reason.
 * @param promise - Promise that should reject.
 * @returns The rejection reason.
 * @throws When the promise resolves instead.
 */
export async function captureRejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("Expected the promise to reject, but it resolved");
}

/**
 * Runs a callback while `window.localStorage` throws on every access, like a
 * browser with site data blocked or storage full, then restores it.
 *
 * Mocking `Storage.prototype` is not enough in happy-dom: once storage has
 * been used, its methods are cached on the instance, so the whole object is
 * swapped instead.
 * @param run - Code to run while storage is unavailable.
 */
export async function withUnavailableStorage(run: () => unknown): Promise<void> {
  const original = Object.getOwnPropertyDescriptor(window, "localStorage");
  const fail = (): never => {
    throw new Error("Storage unavailable");
  };
  const failing = { getItem: fail, setItem: fail, removeItem: fail, clear: fail, key: fail, length: 0 };
  Object.defineProperty(window, "localStorage", { configurable: true, get: () => failing });
  try {
    await run();
  } finally {
    if (original) Object.defineProperty(window, "localStorage", original);
  }
}
