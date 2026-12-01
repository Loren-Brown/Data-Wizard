/** Tests for the data quality client (fetch stubbed; transform service plan). */
import { expect, test } from "bun:test";
import { createHttpDataQualityClient } from "../../../src/clients/data-quality-client.ts";

const ISSUE = { issueId: "boolean_as_text", name: "Boolean stored as text", description: "d", weight: 1, attributes: { values: ["TRUE"] } };

test("activeIssues asks for the table's results and keeps only active issues", async () => {
  const urls: string[] = [];
  const client = createHttpDataQualityClient({
    baseUrl: "http://dq.test",
    timeoutMs: 1000,
    fetchFn: (input) => {
      urls.push(input);
      return Promise.resolve(
        Response.json({
          columns: [
            { schema: "employee", table: "messy", column: "remote_work", issues: [{ ...ISSUE, status: "active" }, { ...ISSUE, issueId: "x", status: "hidden" }] },
            { schema: "employee", table: "messy", column: "email", issues: [{ ...ISSUE, status: "resolved" }] },
          ],
        }),
      );
    },
  });
  expect(await client.activeIssues("c1", "employee", "Messy Table")).toEqual([{ column: "remote_work", issues: [ISSUE] }]);
  expect(urls).toEqual(["http://dq.test/data-quality/results/c1?schema=employee&table=Messy+Table"]);
});

test("a failed call is 502 data_quality_service_unavailable", async () => {
  const client = createHttpDataQualityClient({ baseUrl: "http://dq.test", timeoutMs: 1000, fetchFn: () => Promise.resolve(new Response("", { status: 500 })) });
  try {
    await client.activeIssues("c1", "s", "t");
    throw new Error("Expected a rejection");
  } catch (error) {
    expect((error as { code?: string }).code).toBe("data_quality_service_unavailable");
  }
});
