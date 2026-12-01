/**
 * The web container's server (Docker Compose): serves the built Data Wizard
 * app and forwards each backend service's path prefix to that service, so
 * the browser talks to one origin (no CORS, no service ports published).
 *
 * - Static files come from `WEB_STATIC_DIR`. Any other path that isn't a
 *   service prefix gets `index.html`, for the app's client routing. A file
 *   missing at a deeper path is looked up by name at the root (the page
 *   loads its bundle relatively).
 * - `WEB_ROUTES` maps prefixes to services: `/users=http://users:4001,…`. A
 *   request to the prefix or under it (`/users`, `/users/…`) is forwarded
 *   with its method, path, query, headers, and body. The service's status,
 *   headers, and body come back as they are. An unreachable service gives `502`.
 * - WebSocket upgrades under a prefix are relayed both ways.
 * - `/healthz` answers `ok` (the container's healthcheck).
 *
 * No dependencies: `Bun.serve`, `Bun.file`, `fetch`, and Bun's WebSockets.
 * NOT SECURE, like the rest of the POC: it adds no authentication.
 */
import { basename, resolve, sep } from "node:path";
import type { Server, ServerWebSocket } from "bun";

/** One forwarded path prefix. */
export interface Route {
  /** Path prefix without a trailing slash, e.g. `/users`. */
  prefix: string;
  /** Service base URL without a trailing slash, e.g. `http://users:4001`. */
  upstream: string;
}

/** Options for {@link createWebServer}. */
export interface WebServerOptions {
  hostname: string;
  /** Port to listen on (`0` picks a free one, for tests). */
  port: number;
  /** Folder with the built app (`index.html` and its assets). */
  staticDir: string;
  routes: readonly Route[];
}

/** Per-socket data: the upstream WebSocket URL and the open upstream socket. */
interface SocketData {
  target: string;
}

/** Headers not forwarded: per-connection ones, and ones Bun's fetch recomputes. */
const HOP_HEADERS = new Set(["connection", "keep-alive", "transfer-encoding", "upgrade", "host", "content-length", "content-encoding"]);

/**
 * Parses `WEB_ROUTES`: comma-separated `prefix=upstream` pairs.
 * @param value - e.g. `/users=http://users:4001,/agent=http://agent:4003`.
 * @throws {Error} When a pair is malformed.
 */
export function parseRoutes(value: string): Route[] {
  const pairs = value.split(",").map((pair) => pair.trim()).filter((pair) => pair !== "");
  if (pairs.length === 0) throw new Error("WEB_ROUTES has no routes");
  return pairs.map((pair) => {
    const [prefix = "", upstream = ""] = pair.split("=");
    if (!prefix.startsWith("/") || !/^https?:\/\/[^/]+/.test(upstream)) {
      throw new Error(`WEB_ROUTES: "${pair}" must look like /prefix=http://host:port`);
    }
    return { prefix: prefix.replace(/\/+$/, ""), upstream: upstream.replace(/\/+$/, "") };
  });
}

/**
 * Finds the route for a path: the path is the prefix or under it.
 * @param routes - Routes.
 * @param pathname - Request path.
 */
function routeFor(routes: readonly Route[], pathname: string): Route | undefined {
  return routes.find((route) => pathname === route.prefix || pathname.startsWith(`${route.prefix}/`));
}

/**
 * Copies request headers to forward, adding `X-Forwarded-*`.
 * @param request - Incoming request.
 * @param url - Its URL.
 */
function forwardHeaders(request: Request, url: URL): Headers {
  const headers = new Headers();
  for (const [key, value] of request.headers) if (!HOP_HEADERS.has(key.toLowerCase())) headers.set(key, value);
  headers.set("X-Forwarded-Host", url.host);
  headers.set("X-Forwarded-Proto", url.protocol.replace(":", ""));
  return headers;
}

/**
 * Forwards one HTTP request to a service.
 * @param request - Incoming request.
 * @param url - Its URL.
 * @param route - The matching route.
 */
async function proxy(request: Request, url: URL, route: Route): Promise<Response> {
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  let upstream: Response;
  try {
    upstream = await fetch(`${route.upstream}${url.pathname}${url.search}`, {
      method: request.method,
      headers: forwardHeaders(request, url),
      ...(hasBody ? { body: await request.arrayBuffer() } : {}),
      redirect: "manual",
    });
  } catch {
    return Response.json(
      { error: { code: "upstream_unavailable", message: `${route.prefix} service unreachable` } },
      { status: 502 },
    );
  }
  const headers = new Headers();
  for (const [key, value] of upstream.headers) if (!HOP_HEADERS.has(key.toLowerCase())) headers.set(key, value);
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers });
}

/**
 * Serves a static file, or `index.html` for anything else (client routes).
 * Paths are resolved inside the static folder only.
 * @param staticDir - Absolute static folder.
 * @param pathname - Request path.
 */
async function serveStatic(staticDir: string, pathname: string): Promise<Response> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    decoded = "/";
  }
  const path = resolve(staticDir, `.${decoded}`);
  if (path.startsWith(`${staticDir}${sep}`) && !decoded.endsWith("/")) {
    const file = Bun.file(path);
    if (await file.exists()) return new Response(file);
    // The page loads its bundle as "./index-<hash>.js", which a deeper route
    // (e.g. /a/b) requests as /a/index-<hash>.js: serve that file from the root.
    const name = basename(path);
    if (name.includes(".")) {
      const atRoot = Bun.file(resolve(staticDir, name));
      if (await atRoot.exists()) return new Response(atRoot);
    }
  }
  return new Response(Bun.file(resolve(staticDir, "index.html")), { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/**
 * Starts the web server.
 * @param options - Address, static folder, and routes.
 */
export function createWebServer(options: WebServerOptions): Server<SocketData> {
  const staticDir = resolve(options.staticDir);
  // The upstream socket of each browser socket; messages sent before it opens wait in `pending`.
  const upstreams = new Map<ServerWebSocket<SocketData>, { socket: WebSocket; pending: (string | Buffer)[] }>();

  return Bun.serve<SocketData>({
    hostname: options.hostname,
    port: options.port,

    async fetch(request, server) {
      const url = new URL(request.url);
      if (url.pathname === "/healthz") return new Response("ok");
      const route = routeFor(options.routes, url.pathname);
      if (route === undefined) return serveStatic(staticDir, url.pathname);

      if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
        const target = `${route.upstream.replace(/^http/, "ws")}${url.pathname}${url.search}`;
        if (server.upgrade(request, { data: { target } })) return undefined;
        return new Response("WebSocket upgrade failed", { status: 400 });
      }
      return proxy(request, url, route);
    },

    websocket: {
      open(client) {
        const socket = new WebSocket(client.data.target);
        const entry = { socket, pending: [] as (string | Buffer)[] };
        upstreams.set(client, entry);
        socket.addEventListener("open", () => {
          for (const message of entry.pending) socket.send(message);
          entry.pending = [];
        });
        socket.addEventListener("message", (event: MessageEvent) => {
          client.send(typeof event.data === "string" ? event.data : new Uint8Array(event.data as ArrayBuffer));
        });
        socket.addEventListener("close", (event: CloseEvent) => {
          upstreams.delete(client);
          client.close(event.code === 1005 ? 1000 : event.code, event.reason);
        });
        socket.addEventListener("error", () => {
          upstreams.delete(client);
          client.close(1011, "upstream error");
        });
      },
      message(client, message) {
        const entry = upstreams.get(client);
        if (entry === undefined) return;
        if (entry.socket.readyState === WebSocket.OPEN) entry.socket.send(message);
        else entry.pending.push(message);
      },
      close(client) {
        const entry = upstreams.get(client);
        upstreams.delete(client);
        entry?.socket.close();
      },
    },
  });
}

/**
 * Reads a required environment variable.
 * @param name - Variable name.
 * @throws {Error} When it is missing.
 */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") throw new Error(`${name} is not set`);
  return value.trim();
}

// Entry point: `bun web-server.ts` in the web container.
if (import.meta.main) {
  const server = createWebServer({
    hostname: requireEnv("WEB_HOST"),
    port: Number(requireEnv("WEB_PORT")),
    staticDir: requireEnv("WEB_STATIC_DIR"),
    routes: parseRoutes(requireEnv("WEB_ROUTES")),
  });
  console.log(`Data Wizard web server on ${server.url.toString()} (NOT SECURE: local use only)`);
  /** Stops the server, then exits. */
  const shutdown = (): void => {
    void server.stop().then(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
