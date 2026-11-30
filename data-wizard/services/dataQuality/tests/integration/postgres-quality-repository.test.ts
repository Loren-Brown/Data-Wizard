/** Integration tests for the Postgres quality repository (data quality plan cases 19–23). */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { SQL } from "bun";
import {
  createPostgresQualityRepository,
  type PostgresQualityRepository,
} from "../../src/storage/postgres-quality-repository.ts";
import type { NewIssue } from "../../src/types.ts";
import {
  config,
  createTempConnection,
  deleteTempUsers,
  openAdminConnection,
  requireDatabase,
} from "../helpers/integration-helpers.ts";

let admin: SQL;
let repository: PostgresQualityRepository;

beforeAll(async () => {
  admin = openAdminConnection();
  await requireDatabase(admin);
  repository = createPostgresQualityRepository(config.database);
});

afterAll(async () => {
  await deleteTempUsers(admin);
  await repository.close();
  await admin.close();
});

/**
 * A catalog-like issue for tests.
 * @param issueId - Catalog id.
 * @param weight - Weight.
 */
const issue = (issueId: string, weight = 1): NewIssue => ({
  issueId,
  name: issueId,
  description: `About ${issueId}`,
  weight,
  attributes: { examples: ["a", "b"], rate: 0.5 },
});

/**
 * Counts issues by status for one column.
 * @param connectionId - Connection.
 * @param column - Column name.
 */
async function statuses(connectionId: string, column: string): Promise<Record<string, number>> {
  const rows = (await admin`
    SELECT status, count(*)::int AS n FROM column_data_quality
    WHERE connection_id = ${connectionId} AND column_name = ${column} GROUP BY status`) as { status: string; n: number }[];
  return Object.fromEntries(rows.map((row) => [row.status, row.n]));
}

describe("Postgres quality repository", () => {
  test("ping reports the database as up", async () => {
    expect(await repository.ping()).toBe(true);
  });

  test("19. a re-check marks earlier active issues stale and inserts the new ones; other columns untouched", async () => {
    const { userId, connectionId } = await createTempConnection(admin);
    const base = { connectionId, userId, schema: "employee", table: "messy" };
    await repository.saveEvaluation({
      ...base,
      evaluatedAt: new Date("2026-11-30T01:00:00Z"),
      columns: [
        { column: "status", issues: [issue("status_synonymous_values", 1.5)] },
        { column: "email", issues: [issue("email_invalid_format", 1.5)] },
      ],
    });
    const saved = await repository.saveEvaluation({
      ...base,
      evaluatedAt: new Date("2026-11-30T02:00:00Z"),
      columns: [{ column: "status", issues: [issue("status_nonstandard", 0.5)] }],
    });

    expect(saved.get("status")?.map((i) => [i.issueId, i.status, i.weight])).toEqual([["status_nonstandard", "active", 0.5]]);
    expect(await statuses(connectionId, "status")).toEqual({ active: 1, stale: 1 });
    expect(await statuses(connectionId, "email")).toEqual({ active: 1 });

    const results = await repository.listResults(connectionId, { schema: "employee", table: "messy", includeStale: false });
    const status = results.find((r) => r.column === "status");
    expect(status?.evaluatedAt).toBe("2026-11-30T02:00:00.000Z");
    expect(status?.status).toBe(0.5);
    expect(status?.issues.map((i) => i.issueId)).toEqual(["status_nonstandard"]);
    expect(status?.issues[0]?.attributes).toEqual({ examples: ["a", "b"], rate: 0.5 });

    const withStale = await repository.listResults(connectionId, { includeStale: true });
    expect(withStale.find((r) => r.column === "status")?.issues.map((i) => i.status).sort()).toEqual(["active", "stale"]);
  });

  test("20. hidden and resolved issues are untouched and not raised again", async () => {
    const { userId, connectionId } = await createTempConnection(admin);
    const base = { connectionId, userId, schema: "s", table: "t" };
    await repository.saveEvaluation({
      ...base,
      evaluatedAt: new Date(),
      columns: [{ column: "c", issues: [issue("should_split"), issue("boolean_as_text")] }],
    });
    await admin`UPDATE column_data_quality SET status = 'hidden' WHERE connection_id = ${connectionId} AND issue_id = 'should_split'`;
    await admin`UPDATE column_data_quality SET status = 'resolved' WHERE connection_id = ${connectionId} AND issue_id = 'boolean_as_text'`;

    const saved = await repository.saveEvaluation({
      ...base,
      evaluatedAt: new Date(),
      columns: [{ column: "c", issues: [issue("should_split"), issue("boolean_as_text"), issue("should_be_own_table")] }],
    });
    expect(saved.get("c")?.map((i) => i.issueId)).toEqual(["should_be_own_table"]);
    expect(await statuses(connectionId, "c")).toEqual({ hidden: 1, resolved: 1, active: 1 });
    const [result] = await repository.listResults(connectionId, { includeStale: false });
    expect(result?.status).toBe(1);
  });

  test("21. the evaluation marker is written even with no issues; user_id is the owner", async () => {
    const { userId, connectionId } = await createTempConnection(admin);
    await repository.saveEvaluation({ connectionId, userId, schema: "s", table: "t", evaluatedAt: new Date(), columns: [{ column: "clean", issues: [] }] });
    const results = await repository.listResults(connectionId, { schema: "s", table: "t", includeStale: false });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ column: "clean", status: 0, issues: [] });
    const [row] = (await admin`SELECT user_id FROM column_quality_evaluation WHERE connection_id = ${connectionId}`) as { user_id: string }[];
    expect(row?.user_id).toBe(userId);
  });

  test("22. a failure part-way through rolls back the whole save", async () => {
    const { userId, connectionId } = await createTempConnection(admin);
    const base = { connectionId, userId, schema: "s", table: "t" };
    await repository.saveEvaluation({ ...base, evaluatedAt: new Date(), columns: [{ column: "a", issues: [issue("should_split")] }] });

    let caught: unknown;
    try {
      // The second column's weight breaks the CHECK after the first column was processed.
      await repository.saveEvaluation({
        ...base,
        evaluatedAt: new Date(),
        columns: [
          { column: "a", issues: [issue("boolean_as_text")] },
          { column: "b", issues: [issue("should_split", 9)] },
        ],
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeDefined();
    expect(await statuses(connectionId, "a")).toEqual({ active: 1 });
    expect(await statuses(connectionId, "b")).toEqual({});
    const results = await repository.listResults(connectionId, { includeStale: false });
    expect(results.map((r) => r.column)).toEqual(["a"]);
  });

  test("23. mixed-case names round-trip; deleting the connection deletes its rows", async () => {
    const { userId, connectionId } = await createTempConnection(admin);
    await repository.saveEvaluation({
      connectionId,
      userId,
      schema: "Mixed Case",
      table: "Odd \"Table\"",
      evaluatedAt: new Date(),
      columns: [{ column: "Join Date", issues: [issue("date_nonstandard_format")] }],
    });
    const [result] = await repository.listResults(connectionId, { schema: "Mixed Case", table: "Odd \"Table\"", includeStale: false });
    expect(result).toMatchObject({ schema: "Mixed Case", table: "Odd \"Table\"", column: "Join Date", status: 1 });

    await admin`DELETE FROM warehouse_connections WHERE uuid = ${connectionId}`;
    const [counts] = (await admin`
      SELECT (SELECT count(*) FROM column_data_quality WHERE connection_id = ${connectionId})::int AS issues,
             (SELECT count(*) FROM column_quality_evaluation WHERE connection_id = ${connectionId})::int AS marks`) as {
      issues: number;
      marks: number;
    }[];
    expect(counts).toEqual({ issues: 0, marks: 0 });
  });
});
