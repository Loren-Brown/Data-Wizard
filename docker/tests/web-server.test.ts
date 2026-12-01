/** Tests for the web container's Bun server: static app, proxy, WebSockets (Docker Compose plan). */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "bun";
import { createWebServer, parseRoutes } from "../web-server.ts";

let upstream: Server<undefined>;
let web: Server<{ target: string }>;
let staticDir = "";
/** What the upstream saw for the last request. */
let seen: { method: string; url: string; body: string; headers: Record<string, string> } | null = null;

beforeAll(async () => {
  staticDir = await mkdtemp(join(tmpdir(), "dw-web-"));
  await writeFile(join(staticDir, "index.html"), "<html>app</html>");
  await mkdir(join(staticDir, "assets"));
  await writeFile(join(staticDir, "assets", "app.js"), "console.log(1)");

  // A fake service: echoes requests, answers errors, and echoes WebSocket messages.
  upstream = Bun.serve({
    port: 0,
    async fetch(request, server) {
      const url = new URL(request.url);
      if (url.pathname === "/users/socket" && server.upgrade(request, { data: undefined })) return undefined;
      seen = { method: request.method, url: url.pathname + url.search, body: await request.text(), headers: Object.fromEntries(request.headers) };
      if (url.pathname === "/users/missing") return Response.json({ error: { code: "not_found" } }, { status: 404 });
      return Response.json({ ok: true, path: url.pathname }, { status: 200, headers: { "X-Upstream": "yes" } });
    },
    websocket: {
      message(ws, message) {
        ws.send(`echo:${String(message)}`);
      },
    },
  });

  web = createWebServer({
    hostname: "127.0.0.1",
    port: 0,
    staticDir,
    routes: parseRoutes(`/users=http://127.0.0.1:${String(upstream.port)},/gone=http://127.0.0.1:1`),
  });
});

afterAll(async () => {
  await web.stop(true);
  await upstream.stop(true);
});

/**
 * Calls the web server.
 * @param path - Path and query.
 * @param init - Request options.
 */
const call = (path: string, init?: RequestInit): Promise<Response> => fetch(new URL(path, web.url), init);

describe("parseRoutes", () => {
  test("reads prefix=upstream pairs, trimming slashes", () => {
    expect(parseRoutes(" /users=http://users:4001/ , /data-quality=http://data-quality:4004")).toEqual([
      { prefix: "/users", upstream: "http://users:4001" },
      { prefix: "/data-quality", upstream: "http://data-quality:4004" },
    ]);
  });

  test.each(["users=http://x", "/users", "/users=ftp://x", ""])("rejects %p", (value) => {
    expect(() => parseRoutes(value)).toThrow();
  });
});

describe("static app", () => {
  test("serves files, and index.html for client routes", async () => {
    expect(await (await call("/assets/app.js")).text()).toBe("console.log(1)");
    expect(await (await call("/")).text()).toBe("<html>app</html>");
    const route = await call("/explorer");
    expect(route.status).toBe(200);
    expect(await route.text()).toBe("<html>app</html>");
  });

  test("a relative asset requested from a deeper route is served from the root", async () => {
    await writeFile(join(staticDir, "index-abc.js"), "bundle");
    expect(await (await call("/a/b/index-abc.js")).text()).toBe("bundle");
    // An unknown file still gets the app page.
    expect(await (await call("/a/b/missing.js")).text()).toBe("<html>app</html>");
  });

  test("never serves files outside the static folder", async () => {
    expect(await (await call("/..%2f..%2fetc%2fpasswd")).text()).toBe("<html>app</html>");
  });

  test("/healthz answers ok", async () => {
    expect(await (await call("/healthz")).text()).toBe("ok");
  });
});

describe("proxy", () => {
  test("passes method, path, query, body, and headers, and returns the upstream's status and headers", async () => {
    const response = await call("/users/agent-settings/x?b=1", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:8080" },
      body: JSON.stringify({ model: "m" }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("X-Upstream")).toBe("yes");
    expect(await response.json()).toEqual({ ok: true, path: "/users/agent-settings/x" });
    expect(seen).toMatchObject({ method: "PUT", url: "/users/agent-settings/x?b=1", body: '{"model":"m"}' });
    expect(seen?.headers.origin).toBe("http://localhost:8080");
    expect(seen?.headers["x-forwarded-proto"]).toBe("http");
  });

  test("the prefix itself and a path starting with it but not under it", async () => {
    await call("/users");
    expect(seen?.url).toBe("/users");
    // /usersx is not under /users: it's a client route.
    expect(await (await call("/usersx")).text()).toBe("<html>app</html>");
  });

  test("an upstream error is passed through", async () => {
    const response = await call("/users/missing");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: { code: "not_found" } });
  });

  test("an unreachable upstream is 502", async () => {
    const response = await call("/gone/health");
    expect(response.status).toBe(502);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("upstream_unavailable");
  });
});

describe("WebSockets", () => {
  test("are relayed both ways", async () => {
    const socket = new WebSocket(`ws://127.0.0.1:${String(web.port)}/users/socket`);
    const reply = await new Promise<string>((resolve, reject) => {
      socket.addEventListener("open", () => {
        socket.send("hello");
      });
      socket.addEventListener("message", (event) => {
        resolve(String(event.data));
      });
      socket.addEventListener("error", () => {
        reject(new Error("socket error"));
      });
    });
    expect(reply).toBe("echo:hello");
    socket.close();
  });
});
