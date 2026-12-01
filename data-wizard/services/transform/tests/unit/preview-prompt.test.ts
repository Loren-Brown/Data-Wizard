/** Tests for `bun run prompt:preview` (transform service plan). */
import { expect, test } from "bun:test";

test("the preview prints the fix message, a repair message, and the output schema", async () => {
  const process = Bun.spawn(["bun", "run", "prompt:preview"], { cwd: new URL("../../", import.meta.url).pathname, stdout: "pipe", stderr: "pipe" });
  const [output, code] = await Promise.all([new Response(process.stdout).text(), process.exited]);
  expect(code).toBe(0);
  expect(output).toContain("=== Fix message");
  expect(output).toContain('column "status" of table "employee"."messy"');
  expect(output).toContain("=== Repair message");
  expect(output).toContain("Your reply could not be used:");
  expect(output).toContain("=== Output schema");
  expect(output).toContain('"name": "transform_reply"');
});
