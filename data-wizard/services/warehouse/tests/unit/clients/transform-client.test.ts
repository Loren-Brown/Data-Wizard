/** Tests for the HTTP transform client (fetch stubbed; transform service plan). */
import { describe, expect, test } from "bun:test";
import { createHttpTransformClient } from "../../../src/clients/transform-client.ts";
import { HttpError } from "../../../src/http.ts";
import { DEMO_CONNECTION, VIRTUAL_MESSY } from "../../helpers/fakes.ts";

const BASE = "http://transform.test";

/**
 * A stubbed fetch answering with a fixed status and body, recording URLs.
 * @param status - Response status.
 * @param body - JSON body.
 */
function stub(status: number, body: unknown): { urls: string[]; fetchFn: (input: string) => Promise<Response> } {
  const urls: string[] = [];
  return {
    urls,
    fetchFn: (input) => {
      urls.push(input);
      return Promise.resolve(new Response(JSON.stringify(body), { status }));
    },
  };
}

/**
 * Awaits a promise expected to reject with an HttpError.
 * @param promise - The call.
 */
async function rejection(promise: Promise<unknown>): Promise<HttpError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpError) return error;
    throw error;
  }
  throw new Error("Expected a rejection");
}

describe("createHttpTransformClient", () => {
  test("getVirtual calls /transform/virtual/{id} and returns the tables", async () => {
    const { urls, fetchFn } = stub(200, { tables: [VIRTUAL_MESSY] });
    const client = createHttpTransformClient({ baseUrl: BASE, timeoutMs: 1000, fetchFn });
    expect(await client.getVirtual(DEMO_CONNECTION.id)).toEqual([VIRTUAL_MESSY]);
    expect(urls).toEqual([`${BASE}/transform/virtual/${DEMO_CONNECTION.id}`]);
  });

  test.each([
    ["a 500", stub(500, { error: { code: "x", message: "boom" } })],
    ["a body without tables", stub(200, { nope: [] })],
    ["a malformed table", stub(200, { tables: [{ schema: "employee" }] })],
  ])("%s is 502 transform_service_unavailable", async (_label, { fetchFn }) => {
    const client = createHttpTransformClient({ baseUrl: BASE, timeoutMs: 1000, fetchFn });
    const error = await rejection(client.getVirtual(DEMO_CONNECTION.id));
    expect(error.status).toBe(502);
    expect(error.code).toBe("transform_service_unavailable");
  });

  test("no response is 502", async () => {
    const client = createHttpTransformClient({ baseUrl: BASE, timeoutMs: 1000, fetchFn: () => Promise.reject(new Error("refused")) });
    expect((await rejection(client.getVirtual(DEMO_CONNECTION.id))).message).toContain("Transform service unavailable");
  });
});
