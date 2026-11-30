/**
 * The users service as a request handler: route table, path matching, CORS,
 * and error handling. `server.ts` passes `handle` to Bun.serve; tests call it
 * directly.
 */
import * as agentSettings from "./handlers/agent-settings.ts";
import * as connections from "./handlers/connections.ts";
import { getHealth } from "./handlers/health.ts";
import * as preferences from "./handlers/preferences.ts";
import type { Handler } from "./handlers/types.ts";
import { getUserByEmail } from "./handlers/user.ts";
import { corsHeaders, errorBody, HttpError, respond } from "./http.ts";
import type { UsersRepository } from "./storage/repository.ts";
import type { SecretBox } from "./secret-box.ts";

/** HTTP methods used by the routes. */
export type HttpMethod = "GET" | "POST" | "PUT" | "DELETE";

/** One route. `path` uses OpenAPI template syntax, e.g. `/users/user/{email}`. */
export interface Route {
  method: HttpMethod;
  path: string;
  handler: Handler;
}

/** Every route, matching `openapi.yaml` (checked by tests/unit/openapi.test.ts). */
export const ROUTES: readonly Route[] = [
  { method: "GET", path: "/users/health", handler: getHealth },
  { method: "GET", path: "/users/user/{email}", handler: getUserByEmail },
  { method: "GET", path: "/users/app-preferences/{userId}", handler: preferences.getPreferences },
  { method: "POST", path: "/users/app-preferences/{userId}", handler: preferences.updatePreferences },
  { method: "GET", path: "/users/connections/{userId}", handler: connections.listConnections },
  { method: "POST", path: "/users/connection", handler: connections.createConnection },
  { method: "GET", path: "/users/connection/{connectionId}", handler: connections.getConnection },
  { method: "PUT", path: "/users/connection/{connectionId}", handler: connections.updateConnection },
  { method: "DELETE", path: "/users/connection/{connectionId}", handler: connections.deleteConnection },
  { method: "GET", path: "/users/agent-settings/{userId}", handler: agentSettings.getAgentSettings },
  { method: "PUT", path: "/users/agent-settings/{userId}", handler: agentSettings.saveAgentSettings },
  { method: "DELETE", path: "/users/agent-settings/{userId}/api-key", handler: agentSettings.removeAgentApiKey },
  { method: "GET", path: "/users/agent-settings/{userId}/secret", handler: agentSettings.getAgentSecret },
];

/** Options for {@link createApp}. */
export interface AppOptions {
  repository: UsersRepository;
  /** Encrypts and decrypts saved agent API keys. */
  secretBox: SecretBox;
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

/**
 * Matches a request path against a route template.
 * @param template - e.g. `/users/connection/{connectionId}`.
 * @param pathname - Raw request path, e.g. `/users/connection/abc`.
 * @returns Decoded parameters, or `null` when the path does not match.
 */
function matchPath(template: string, pathname: string): Record<string, string> | null {
  const expected = template.split("/");
  const actual = pathname.split("/");
  if (expected.length !== actual.length) return null;
  const params: Record<string, string> = {};
  for (const [index, part] of expected.entries()) {
    const value = actual[index] ?? "";
    const name = /^\{(\w+)\}$/.exec(part)?.[1];
    if (name === undefined) {
      if (part !== value) return null;
      continue;
    }
    if (value === "") return null;
    // Segments were split before decoding, so an encoded "/" stays inside one parameter.
    try {
      params[name] = decodeURIComponent(value);
    } catch {
      params[name] = value;
    }
  }
  return params;
}

/**
 * Builds the users service request handler.
 * @param options - Repository, CORS origin, and error logger.
 */
export function createApp(options: AppOptions): App {
  const cors = corsHeaders(options.corsOrigin);
  const logError = options.onError ?? ((error: unknown) => {
    console.error("Unhandled error:", error);
  });

  /**
   * Routes one request. Order: find routes whose path matches; answer CORS
   * preflight; pick the route for the method (or 405); run it.
   * @param request - Incoming request.
   */
  async function handle(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    try {
      const matches = ROUTES.flatMap((route) => {
        const params = matchPath(route.path, pathname);
        return params ? [{ route, params }] : [];
      });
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
        repository: options.repository,
        secretBox: options.secretBox,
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
