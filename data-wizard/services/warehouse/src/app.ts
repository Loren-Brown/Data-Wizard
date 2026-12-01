/**
 * The warehouse service as a request handler: route table, path matching,
 * CORS, and error handling. `server.ts` passes `handle` to Bun.serve; tests
 * call it directly.
 */
import { sampleData } from "./handlers/data.ts";
import { describeWarehouse } from "./handlers/description.ts";
import { getHealth } from "./handlers/health.ts";
import type { Handler } from "./handlers/types.ts";
import { checkVirtualQueries } from "./handlers/virtual-check.ts";
import { listWarehouses } from "./handlers/warehouses.ts";
import { corsHeaders, errorBody, HttpError, respond } from "./http.ts";
import type { TransformClient } from "./clients/transform-client.ts";
import type { UsersClient } from "./clients/users-client.ts";
import type { WarehouseGateway } from "./gateway/warehouse-gateway.ts";

/** HTTP methods used by the routes. */
export type HttpMethod = "GET" | "POST";

/** One route. `path` uses OpenAPI template syntax, e.g. `/warehouse/{userId}`. */
export interface Route {
  method: HttpMethod;
  path: string;
  handler: Handler;
}

/** Every route, matching `openapi.yaml` (checked by tests/unit/openapi.test.ts). */
export const ROUTES: readonly Route[] = [
  { method: "GET", path: "/warehouse/health", handler: getHealth },
  { method: "POST", path: "/warehouse/data", handler: sampleData },
  { method: "GET", path: "/warehouse/description/{warehouseConnectionId}", handler: describeWarehouse },
  { method: "POST", path: "/warehouse/virtual/check", handler: checkVirtualQueries },
  { method: "GET", path: "/warehouse/{userId}", handler: listWarehouses },
];

/** Options for {@link createApp}. */
export interface AppOptions {
  users: UsersClient;
  warehouses: WarehouseGateway;
  /** Transform service client (virtual tables). */
  transforms: TransformClient;
  /** Browser origin allowed by CORS. */
  corsOrigin: string;
  /** Called with unexpected (non-HttpError) errors. Defaults to `console.error`. */
  onError?: (error: unknown) => void;
}

/** The service: a request handler plus its route table. */
export interface App {
  handle: (request: Request) => Promise<Response>;
  routes: readonly Route[];
}

/** A route whose path matched a request. */
interface PathMatch {
  route: Route;
  params: Record<string, string>;
  /** Number of literal (non-parameter) segments; higher is more specific. */
  literals: number;
}

/**
 * Matches a request path against a route template.
 * @param template - e.g. `/warehouse/description/{warehouseConnectionId}`.
 * @param pathname - Raw request path.
 * @returns Decoded parameters and the literal-segment count, or `null`.
 */
function matchPath(template: string, pathname: string): { params: Record<string, string>; literals: number } | null {
  const expected = template.split("/");
  const actual = pathname.split("/");
  if (expected.length !== actual.length) return null;
  const params: Record<string, string> = {};
  let literals = 0;
  for (const [index, part] of expected.entries()) {
    const value = actual[index] ?? "";
    const name = /^\{(\w+)\}$/.exec(part)?.[1];
    if (name === undefined) {
      if (part !== value) return null;
      literals += 1;
      continue;
    }
    if (value === "") return null;
    try {
      params[name] = decodeURIComponent(value);
    } catch {
      params[name] = value;
    }
  }
  return { params, literals };
}

/**
 * Finds the routes for a path. When several templates match (for example
 * `/warehouse/data` and `/warehouse/{userId}`), only the most specific ones
 * are kept, so literal paths always win over parameters.
 * @param pathname - Raw request path.
 */
function findRoutes(pathname: string): PathMatch[] {
  const matches = ROUTES.flatMap((route) => {
    const match = matchPath(route.path, pathname);
    return match ? [{ route, ...match }] : [];
  });
  const best = Math.max(...matches.map((match) => match.literals));
  return matches.filter((match) => match.literals === best);
}

/**
 * Builds the warehouse service request handler.
 * @param options - Clients, CORS origin, and error logger.
 */
export function createApp(options: AppOptions): App {
  const cors = corsHeaders(options.corsOrigin);
  const logError =
    options.onError ??
    ((error: unknown) => {
      console.error("Unhandled error:", error);
    });

  /**
   * Routes one request. Order: find the most specific matching routes;
   * answer CORS preflight; pick the route for the method (or 405); run it.
   * @param request - Incoming request.
   */
  async function handle(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    try {
      const matches = findRoutes(pathname);
      if (matches.length === 0) throw new HttpError(404, "not_found", `No route for ${pathname}`);

      if (request.method === "OPTIONS") return respond(204, null, cors);

      const match = matches.find(({ route }) => route.method === request.method);
      if (!match) {
        const allow = matches.map(({ route }) => route.method).join(", ");
        return respond(405, errorBody(new HttpError(405, "method_not_allowed", `Use ${allow}`)), {
          ...cors,
          Allow: allow,
        });
      }

      const result = await match.route.handler({
        params: match.params,
        request,
        users: options.users,
        warehouses: options.warehouses,
        transforms: options.transforms,
      });
      return respond(result.status, result.body, cors);
    } catch (error) {
      if (error instanceof HttpError) return respond(error.status, errorBody(error), cors);
      logError(error);
      return respond(500, errorBody(new HttpError(500, "internal_error", "Internal server error")), cors);
    }
  }

  return { handle, routes: ROUTES };
}
