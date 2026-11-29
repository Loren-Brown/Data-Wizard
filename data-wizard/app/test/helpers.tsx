/**
 * Shared test helpers: provider wrappers, a memory router, viewport control,
 * and a spy-able user client.
 */
import type { ReactElement } from "react";
import { act, render, type RenderResult } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, type RouteObject } from "react-router";
import { AppProviders } from "../src/AppProviders.tsx";
import { routes } from "../src/router.tsx";
import { SESSION_STORAGE_KEY } from "../src/state/session-storage.ts";
import {
  ANALYST_SEED,
  createMockUserClient,
  ENGINEER_SEED,
  type MockUserClient,
} from "../src/services/user/mock-user-client.ts";
import type { User } from "../src/services/user/types.ts";

/** Seed user with dev mode off. */
export const ANALYST: User = ANALYST_SEED;
/** Seed user with dev mode on. */
export const ENGINEER: User = ENGINEER_SEED;

/** Options for {@link renderApp} and {@link renderWithProviders}. */
export interface RenderOptions {
  /** Starting URL. Defaults to `/`. */
  route?: string;
  /** User to restore as signed in. Omit to start signed out. */
  signedInAs?: User;
  /** Client to inject. Defaults to a fresh mock client. */
  client?: MockUserClient;
}

/** Result of a render helper, including the router for location checks. */
export interface AppRenderResult extends RenderResult {
  router: ReturnType<typeof createMemoryRouter>;
  client: MockUserClient;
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
  if (options.signedInAs) {
    window.localStorage.setItem(SESSION_STORAGE_KEY, options.signedInAs.id);
  }
  const router = createMemoryRouter(routeTable, {
    initialEntries: [options.route ?? "/"],
  });
  const result = render(
    <AppProviders client={client} motion={false}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { ...result, router, client };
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
