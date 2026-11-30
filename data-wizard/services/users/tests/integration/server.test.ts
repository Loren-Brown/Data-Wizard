/** Full HTTP integration test through Bun.serve (plan case 21). */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { SQL, Server } from "bun";
import { createApp } from "../../src/app.ts";
import { createPostgresRepository, type PostgresRepository } from "../../src/storage/postgres-repository.ts";
import { createSecretBox } from "../../src/secret-box.ts";
import {
  config,
  createTempUser,
  deleteTempUsers,
  LOREN_ID,
  openAdminConnection,
  requireDatabase,
} from "../helpers/integration-helpers.ts";

let admin: SQL;
let repository: PostgresRepository;
let server: Server<undefined>;

beforeAll(async () => {
  admin = openAdminConnection();
  await requireDatabase(admin);
  repository = createPostgresRepository(config.database);
  const secretBox = createSecretBox(config.agentSettingsEncryptionKey);
  const app = createApp({ repository, secretBox, corsOrigin: config.corsOrigin });
  // Port 0: the OS picks a free port, so this never clashes with a running service.
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: app.handle });
});

afterAll(async () => {
  await deleteTempUsers(admin);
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

  test("10. a saved agent key is stored only as ciphertext and read back through /secret", async () => {
    const { userId } = await createTempUser(admin);
    const apiKey = "sk-integration-0123456789wxyz";
    const put = await fetch(new URL(`/users/agent-settings/${userId}`, server.url), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gpt-5-mini", apiKey }),
    });
    expect(put.status).toBe(200);
    expect(await put.text()).not.toContain("0123456789");

    // No column holds the plain key.
    const [row] = (await admin`
      SELECT model, api_key_ciphertext, api_key_iv, api_key_hint FROM agent_settings WHERE user_id = ${userId}`) as {
      model: string;
      api_key_ciphertext: Uint8Array;
      api_key_iv: Uint8Array;
      api_key_hint: string;
    }[];
    expect(row?.model).toBe("gpt-5-mini");
    expect(row?.api_key_hint).toBe("wxyz");
    expect(Buffer.from(row?.api_key_ciphertext ?? []).toString("latin1")).not.toContain("0123456789");
    expect(row?.api_key_iv).toHaveLength(12);

    const secret = await fetch(new URL(`/users/agent-settings/${userId}/secret`, server.url));
    expect(await secret.json()).toEqual({ userId, model: "gpt-5-mini", apiKey });
  });
});
