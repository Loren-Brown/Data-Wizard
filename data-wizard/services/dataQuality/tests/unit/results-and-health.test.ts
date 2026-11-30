/** Tests for the results endpoint, health, and routing (data quality plan cases 16–17). */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { CONNECTION } from "../helpers/fakes.ts";
import { createTestService, errorCode, type TestService } from "../helpers/http-helpers.ts";

let service: TestService;

beforeEach(async () => {
  service = createTestService();
  // Two columns of one table and one of another, then a re-check that makes one issue stale.
  await service.repository.saveEvaluation({
    connectionId: CONNECTION.id,
    userId: CONNECTION.userId,
    schema: "employee",
    table: "messy",
    evaluatedAt: new Date("2026-11-30T01:00:00Z"),
    columns: [
      { column: "email", issues: [{ issueId: "email_invalid_format", name: "n", description: "d", weight: 1.5, attributes: {} }] },
      { column: "status", issues: [] },
    ],
  });
  await service.repository.saveEvaluation({
    connectionId: CONNECTION.id,
    userId: CONNECTION.userId,
    schema: "employee",
    table: "messy",
    evaluatedAt: new Date("2026-11-30T02:00:00Z"),
    columns: [{ column: "email", issues: [] }],
  });
  await service.repository.saveEvaluation({
    connectionId: CONNECTION.id,
    userId: CONNECTION.userId,
    schema: "movie",
    table: "ratings",
    evaluatedAt: new Date("2026-11-30T03:00:00Z"),
    columns: [{ column: "rating", issues: [] }],
  });
});

afterEach(async () => {
  await service.stop();
});

/**
 * Column names in a results body.
 * @param body - Parsed body.
 */
const names = (body: unknown): string[] => (body as { columns: { column: string }[] }).columns.map((c) => c.column);

describe("GET /data-quality/results/{warehouseConnectionId}", () => {
  test("16. filters by schema and table", async () => {
    expect(names((await service.call("GET", `/data-quality/results/${CONNECTION.id}`)).body)).toEqual(["email", "status", "rating"]);
    expect(names((await service.call("GET", `/data-quality/results/${CONNECTION.id}?schema=movie`)).body)).toEqual(["rating"]);
    expect(names((await service.call("GET", `/data-quality/results/${CONNECTION.id}?schema=employee&table=messy`)).body)).toEqual(["email", "status"]);
  });

  test("16. stale issues are left out unless includeStale=true", async () => {
    const plain = (await service.call("GET", `/data-quality/results/${CONNECTION.id}?schema=employee&table=messy`)).body as {
      columns: { column: string; status: number; issues: unknown[] }[];
    };
    expect(plain.columns.find((c) => c.column === "email")).toMatchObject({ status: 0, issues: [] });
    const withStale = (await service.call("GET", `/data-quality/results/${CONNECTION.id}?includeStale=true`)).body as {
      columns: { column: string; status: number; issues: { status: string }[] }[];
    };
    const email = withStale.columns.find((c) => c.column === "email");
    expect(email?.issues.map((i) => i.status)).toEqual(["stale"]);
    expect(email?.status).toBe(0);
  });

  test("16. a never-checked table is an empty list; bad input is 400", async () => {
    expect((await service.call("GET", `/data-quality/results/${CONNECTION.id}?schema=x&table=y`)).body).toEqual({ columns: [] });
    expect((await service.call("GET", `/data-quality/results/${CONNECTION.id}?table=messy`)).status).toBe(400);
    expect((await service.call("GET", `/data-quality/results/${CONNECTION.id}?includeStale=maybe`)).status).toBe(400);
    expect(errorCode((await service.call("GET", "/data-quality/results/not-a-uuid")).body)).toBe("invalid_id");
  });
});

describe("health and routing", () => {
  test("17. health is ok when everything answers, 503 naming what's down", async () => {
    expect((await service.call("GET", "/data-quality/health")).body).toEqual({
      status: "ok",
      database: "ok",
      usersService: "ok",
      warehouseService: "ok",
      agentService: "ok",
    });
    service.repository.databaseDown = true;
    service.agent.healthy = false;
    const down = await service.call("GET", "/data-quality/health");
    expect(down.status).toBe(503);
    expect(down.body).toMatchObject({ status: "unavailable", database: "unreachable", agentService: "unreachable", usersService: "ok" });
  });

  test("unknown paths are 404, wrong methods 405, OPTIONS 204", async () => {
    expect((await service.call("GET", "/data-quality/nope")).status).toBe(404);
    expect((await service.call("GET", "/data-quality/evaluate/table")).status).toBe(405);
    expect((await service.call("OPTIONS", "/data-quality/evaluate/table")).status).toBe(204);
  });
});
