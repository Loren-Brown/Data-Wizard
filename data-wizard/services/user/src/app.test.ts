import { describe, expect, test } from "bun:test";
import { withServer } from "@data-wizard/service-common";
import { createApp } from "./app";
import { createPool } from "./client";
import { loadConfig } from "./config";
import type { Query } from "./routes";

const LOREN_ROW = {
  first_name: "Loren",
  last_name: "Brown",
  email: "loren.brown@realfakedomain.com",
  dark_mode: true,
  dev_mode: true,
};
const LOREN = {
  firstName: "Loren",
  lastName: "Brown",
  email: "loren.brown@realfakedomain.com",
  darkMode: true,
  devMode: true,
};

function fakeQuery(fail = false) {
  const state = { dark_mode: true, dev_mode: true };
  const calls: { sql: string; params?: unknown[] }[] = [];
  const query: Query = async (sql, params) => {
    calls.push({ sql, params });
    if (fail) throw new Error("connection refused");
    if (sql.includes("UPDATE users")) {
      const email = params?.[2];
      if (email !== LOREN.email) return { rows: [] };
      if (typeof params?.[0] === "boolean") state.dark_mode = params[0];
      if (typeof params?.[1] === "boolean") state.dev_mode = params[1];
      return { rows: [{ ...state }] };
    }
    if (!sql.includes("FROM users")) return { rows: [{ "?column?": 1 }] };
    if (params?.length) {
      return { rows: params[0] === LOREN.email ? [{ ...LOREN_ROW, ...state }] : [] };
    }
    return { rows: [{ ...LOREN_ROW, ...state }] };
  };
  return { query, calls };
}

const serve = (query: Query, fn: (url: string) => Promise<void>) =>
  withServer(createApp(loadConfig({}), { query }), fn);

describe("user service health", () => {
  test("GET /health is ok when postgres responds", async () => {
    await serve(fakeQuery().query, async (url) => {
      const res = await fetch(`${url}/health`);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.service).toBe("user");
      expect(body.dependencies.postgres.status).toBe("ok");
    });
  });

  test("GET /health is degraded with a postgres error when the query fails", async () => {
    await serve(fakeQuery(true).query, async (url) => {
      const res = await fetch(`${url}/health`);
      expect(res.status).toBe(503);
      expect((await res.json()).dependencies.postgres).toEqual({
        status: "down",
        error: "connection refused",
      });
    });
  });
});

describe("GET /users", () => {
  test("maps rows to camelCase users including darkMode and devMode", async () => {
    await serve(fakeQuery().query, async (url) => {
      const res = await fetch(`${url}/users`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual([LOREN]);
    });
  });

  test("returns 503 when the query fails", async () => {
    await serve(fakeQuery(true).query, async (url) => {
      const res = await fetch(`${url}/users`);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "Users database unavailable" });
    });
  });
});

describe("GET /users/:email", () => {
  test("returns the matching user and passes the email as a query parameter", async () => {
    const { query, calls } = fakeQuery();
    await serve(query, async (url) => {
      const res = await fetch(`${url}/users/${encodeURIComponent(LOREN.email)}`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(LOREN);
    });
    expect(calls.at(-1)?.params).toEqual([LOREN.email]);
  });

  test("returns 404 when no user has that email", async () => {
    await serve(fakeQuery().query, async (url) => {
      const res = await fetch(`${url}/users/nobody%40example.com`);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "User not found" });
    });
  });
});

const preferencesUrl = (url: string, email: string) =>
  `${url}/users/${encodeURIComponent(email)}/preferences`;

const putPreferences = (url: string, email: string, body: unknown) =>
  fetch(preferencesUrl(url, email), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe("GET /users/:email/preferences", () => {
  test("returns darkMode and devMode", async () => {
    await serve(fakeQuery().query, async (url) => {
      const res = await fetch(preferencesUrl(url, LOREN.email));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ darkMode: true, devMode: true });
    });
  });

  test("returns 404 for an unknown email", async () => {
    await serve(fakeQuery().query, async (url) => {
      const res = await fetch(preferencesUrl(url, "nobody@example.com"));
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "User not found" });
    });
  });
});

describe("PUT /users/:email/preferences", () => {
  test("updates darkMode and returns both preferences", async () => {
    const { query, calls } = fakeQuery();
    await serve(query, async (url) => {
      const res = await putPreferences(url, LOREN.email, { darkMode: false });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ darkMode: false, devMode: true });
    });
    expect(calls.at(-1)?.params).toEqual([false, null, LOREN.email]);
  });

  test("updates devMode and returns both preferences", async () => {
    const { query, calls } = fakeQuery();
    await serve(query, async (url) => {
      const res = await putPreferences(url, LOREN.email, { devMode: false });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ darkMode: true, devMode: false });
    });
    expect(calls.at(-1)?.params).toEqual([null, false, LOREN.email]);
  });

  test("returns 400 when neither preference is a boolean", async () => {
    const { query, calls } = fakeQuery();
    await serve(query, async (url) => {
      for (const body of [{}, { darkMode: "yes" }, { devMode: 1 }]) {
        const res = await putPreferences(url, LOREN.email, body);
        expect(res.status).toBe(400);
        expect((await res.json()).error).toContain("darkMode");
      }
    });
    expect(calls).toHaveLength(0);
  });

  test("returns 404 for an unknown email", async () => {
    await serve(fakeQuery().query, async (url) => {
      const res = await putPreferences(url, "nobody@example.com", { darkMode: true });
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "User not found" });
    });
  });

  test("returns 503 when the query fails", async () => {
    await serve(fakeQuery(true).query, async (url) => {
      const res = await putPreferences(url, LOREN.email, { darkMode: true });
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "Users database unavailable" });
    });
  });
});

describe("config and client", () => {
  test("config defaults to port 4003, the users database, and the users_svc role", () => {
    const config = loadConfig({});
    expect(config.PORT).toBe(4003);
    expect(config.SESSION_TTL_MINUTES).toBe(60);
    expect(config.PGHOST).toBe("localhost");
    expect(config.PGPORT).toBe(5432);
    expect(config.PGDATABASE).toBe("users");
    expect(config.PGUSER).toBe("users_svc");
  });

  test("createPool constructs without connecting", async () => {
    const pool = createPool(loadConfig({ PGPORT: "6543" }));
    expect(pool.options.port).toBe(6543);
    expect(pool.options.database).toBe("users");
    expect(pool.totalCount).toBe(0);
    await pool.end();
  });
});
