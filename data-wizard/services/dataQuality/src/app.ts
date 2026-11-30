/**
 * The data quality service as a request handler: route table, path matching,
 * CORS, and error handling. `server.ts` passes `handle` to Bun.serve; tests
 * call it directly or through Bun.serve.
 */
import type { AgentClient } from "./clients/agent-client.ts";
import type { Evaluator } from "./evaluation/evaluator.ts";
import { evaluateColumn, evaluateTable } from "./handlers/evaluate.ts";
import { getHealth } from "./handlers/health.ts";
import { getResults } from "./handlers/results.ts";
import type { Handler } from "./handlers/types.ts";
import { corsHeaders, errorBody, HttpError, respond } from "./http.ts";
import type { QualityRepository } from "./storage/quality-repository.ts";
import type { UsersClient } from "./clients/users-client.ts";
import type { WarehouseClient } from "./clients/warehouse-client.ts";

/** HTTP methods used by the routes. */
export type HttpMethod = "GET" | "POST";

/** One route. `path` uses OpenAPI template syntax, e.g. `/data-quality/results/{warehouseConnectionId}`. */
export interface Route {
  method: HttpMethod;
  path: string;
  handler: Handler;
}

/** Every route, matching `openapi.yaml` (checked by tests/unit/openapi.test.ts). */
export const ROUTES: readonly Route[] = [
  { method: "GET", path: "/data-quality/health", handler: getHealth },
  { method: "POST", path: "/data-quality/evaluate/table", handler: evaluateTable },
  { method: "POST", path: "/data-quality/evaluate/column", handler: evaluateColumn },
  { method: "GET", path: "/data-quality/results/{warehouseConnectionId}", handler: getResults },
];

/** Options for {@link createApp}. */
export interface AppOptions {
  evaluator: Evaluator;
  repository: QualityRepository;
  users: UsersClient;
  warehouse: WarehouseClient;
  agent: AgentClient;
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
 * @param template - e.g. `/data-quality/results/{warehouseConnectionId}`.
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
 * `/data-quality/evaluate/table` and a parameter route), only the most specific ones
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
 * Builds the data quality service request handler.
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
        url: new URL(request.url),
        evaluator: options.evaluator,
        repository: options.repository,
        users: options.users,
        warehouse: options.warehouse,
        agent: options.agent,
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
