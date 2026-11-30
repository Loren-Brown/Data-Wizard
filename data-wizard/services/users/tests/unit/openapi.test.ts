/** Tests that openapi.yaml matches the implemented routes (plan case 17). */
import { describe, expect, test } from "bun:test";
import { createTestApp } from "../helpers/http-helpers.ts";

const HTTP_METHODS = new Set(["get", "post", "put", "delete", "patch", "options", "head"]);

/** Reads openapi.yaml and returns its version and "METHOD /path" operations. */
async function readSpec(): Promise<{ version: string; operations: string[] }> {
  const text = await Bun.file(new URL("../../openapi.yaml", import.meta.url)).text();
  const spec = Bun.YAML.parse(text) as { openapi: string; paths: Record<string, Record<string, unknown>> };
  const operations = Object.entries(spec.paths).flatMap(([path, item]) =>
    Object.keys(item)
      .filter((key) => HTTP_METHODS.has(key))
      .map((method) => `${method.toUpperCase()} ${path}`),
  );
  return { version: spec.openapi, operations: operations.sort() };
}

describe("openapi.yaml", () => {
  test("17. is OpenAPI 3.1.0 and documents exactly the implemented routes", async () => {
    const { app } = createTestApp();
    const { version, operations } = await readSpec();
    const implemented = app.routes.map((route) => `${route.method} ${route.path}`).sort();
    expect(version).toBe("3.1.0");
    expect(operations).toEqual(implemented);
  });
});
