import { describe, expect, test } from "bun:test";
import { withServer } from "@data-wizard/service-common";
import { createApp } from "./app";
import { createPool } from "./client";
import { loadConfig } from "./config";
import type { Query } from "./routes";

const TABLE_ROWS = [
  { table_schema: "raw_movielens", table_name: "ratings", table_type: "BASE TABLE" },
  { table_schema: "raw_employee", table_name: "messy_employee_dataset", table_type: "BASE TABLE" },
  { table_schema: "raw_movielens", table_name: "movies", table_type: "BASE TABLE" },
];

function fakeQuery(fail = false) {
  const calls: string[] = [];
  const query: Query = async (sql) => {
    calls.push(sql);
    if (fail) throw new Error("connection refused");
    return { rows: sql.includes("information_schema") ? TABLE_ROWS : [{ "?column?": 1 }] };
  };
  return { query, calls };
}

const serve = (query: Query, fn: (url: string) => Promise<void>) =>
  withServer(createApp(loadConfig({}), { query }), fn);

describe("warehouse service health", () => {
  test("GET /health is ok when postgres responds", async () => {
    await serve(fakeQuery().query, async (url) => {
      const res = await fetch(`${url}/health`);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.service).toBe("warehouse");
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

describe("GET /warehouses", () => {
  test("lists all four warehouses with public fields only", async () => {
    await serve(fakeQuery().query, async (url) => {
      const body = await (await fetch(`${url}/warehouses`)).json();
      expect(body).toHaveLength(4);
      for (const warehouse of body) {
        expect(Object.keys(warehouse).sort()).toEqual(["id", "name", "type"]);
      }
    });
  });
});

describe("GET /warehouses/:id/status", () => {
  test("real warehouse is online with latency when the query succeeds", async () => {
    await serve(fakeQuery().query, async (url) => {
      const body = await (await fetch(`${url}/warehouses/local-postgres/status`)).json();
      expect(body.id).toBe("local-postgres");
      expect(body.status).toBe("online");
      expect(typeof body.latencyMs).toBe("number");
      expect(typeof body.checkedAt).toBe("string");
    });
  });

  test("real warehouse is offline with an error when the query fails", async () => {
    await serve(fakeQuery(true).query, async (url) => {
      const res = await fetch(`${url}/warehouses/local-postgres/status`);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.status).toBe("offline");
      expect(body.error).toBe("connection refused");
    });
  });

  test("fake warehouses are always offline and never query", async () => {
    const { query, calls } = fakeQuery();
    await serve(query, async (url) => {
      for (const id of ["snowflake-prod", "bigquery-analytics", "redshift-legacy"]) {
        const body = await (await fetch(`${url}/warehouses/${id}/status`)).json();
        expect(body.status).toBe("offline");
      }
    });
    expect(calls).toHaveLength(0);
  });

  test("unknown warehouse returns 404", async () => {
    await serve(fakeQuery().query, async (url) => {
      const res = await fetch(`${url}/warehouses/nope/status`);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "Unknown warehouse" });
    });
  });
});

describe("GET /warehouses/:id/schemas", () => {
  test("groups tables by schema, sorted", async () => {
    await serve(fakeQuery().query, async (url) => {
      const body = await (await fetch(`${url}/warehouses/local-postgres/schemas`)).json();
      expect(body).toEqual([
        {
          schema: "raw_employee",
          tables: [{ name: "messy_employee_dataset", type: "BASE TABLE" }],
        },
        {
          schema: "raw_movielens",
          tables: [
            { name: "movies", type: "BASE TABLE" },
            { name: "ratings", type: "BASE TABLE" },
          ],
        },
      ]);
    });
  });

  test("real warehouse returns 503 when the query fails", async () => {
    await serve(fakeQuery(true).query, async (url) => {
      const res = await fetch(`${url}/warehouses/local-postgres/schemas`);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "Warehouse offline" });
    });
  });

  test("fake warehouses return 503", async () => {
    await serve(fakeQuery().query, async (url) => {
      const res = await fetch(`${url}/warehouses/snowflake-prod/schemas`);
      expect(res.status).toBe(503);
    });
  });

  test("unknown warehouse returns 404", async () => {
    await serve(fakeQuery().query, async (url) => {
      expect((await fetch(`${url}/warehouses/nope/schemas`)).status).toBe(404);
    });
  });
});

describe("config and client", () => {
  test("config defaults to port 4004, the local warehouse, and the warehouse_svc role", () => {
    const config = loadConfig({});
    expect(config.PORT).toBe(4004);
    expect(config.PGHOST).toBe("localhost");
    expect(config.PGPORT).toBe(5432);
    expect(config.PGDATABASE).toBe("warehouse");
    expect(config.PGUSER).toBe("warehouse_svc");
  });

  test("createPool constructs without connecting", async () => {
    const pool = createPool(loadConfig({ PGPORT: "6543" }));
    expect(pool.options.port).toBe(6543);
    expect(pool.totalCount).toBe(0);
    await pool.end();
  });
});
