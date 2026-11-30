/** Tests that openapi.yaml matches the implemented routes (data quality plan case 18). */
import { describe, expect, test } from "bun:test";
import { ROUTES } from "../../src/app.ts";

const HTTP_METHODS = new Set(["get", "post", "put", "delete", "patch", "options", "head"]);

/** Reads openapi.yaml. */
async function readSpec(): Promise<{ version: string; description: string; operations: string[] }> {
  const text = await Bun.file(new URL("../../openapi.yaml", import.meta.url)).text();
  const spec = Bun.YAML.parse(text) as {
    openapi: string;
    info: { description: string };
    paths: Record<string, Record<string, unknown>>;
  };
  const operations = Object.entries(spec.paths).flatMap(([path, item]) =>
    Object.keys(item)
      .filter((key) => HTTP_METHODS.has(key))
      .map((method) => `${method.toUpperCase()} ${path}`),
  );
  return { version: spec.openapi, description: spec.info.description, operations: operations.sort() };
}

describe("openapi.yaml", () => {
  test("18. is OpenAPI 3.1.0 and documents exactly the implemented routes", async () => {
    const { version, operations } = await readSpec();
    expect(version).toBe("3.1.0");
    expect(operations).toEqual(ROUTES.map((route) => `${route.method} ${route.path}`).sort());
  });

  test("18. the description states that the service is not secure", async () => {
    expect((await readSpec()).description).toContain("NOT A SECURE SERVICE");
  });
});
