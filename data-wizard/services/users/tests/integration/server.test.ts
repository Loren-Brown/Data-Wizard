/** Full HTTP integration test through Bun.serve (plan case 21). */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { SQL, Server } from "bun";
import { createApp } from "../../src/app.ts";
import { createPostgresRepository, type PostgresRepository } from "../../src/postgres-repository.ts";
import { config, LOREN_ID, openAdminConnection, requireDatabase } from "../../test/integration-helpers.ts";

let admin: SQL;
let repository: PostgresRepository;
let server: Server<undefined>;

beforeAll(async () => {
  admin = openAdminConnection();
  await requireDatabase(admin);
  repository = createPostgresRepository(config.database);
  const app = createApp({ repository, corsOrigin: config.corsOrigin });
  // Port 0: the OS picks a free port, so this never clashes with a running service.
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: app.handle });
});

afterAll(async () => {
  await server.stop(true);
  await repository.close();
  await admin.close();
});

describe("users service over HTTP", () => {
  test("21. GET /users/health returns 200 ok", async () => {
    const response = await fetch(new URL("/users/health", server.url));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", database: "ok" });
  });

  test("21. GET /users/user/{email} returns Loren's record, including userId", async () => {
    const response = await fetch(new URL("/users/user/loren.brown%40data-wizard.demo", server.url));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      userId: LOREN_ID,
      firstName: "Loren",
      lastName: "Brown",
      email: "loren.brown@data-wizard.demo",
    });
  });

  test("21. a CORS preflight from the app's origin succeeds", async () => {
    const response = await fetch(new URL(`/users/app-preferences/${LOREN_ID}`, server.url), {
      method: "OPTIONS",
      headers: {
        Origin: config.corsOrigin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(config.corsOrigin);
    expect(response.headers.get("Access-Control-Allow-Methods")).toContain("POST");
  });
});
