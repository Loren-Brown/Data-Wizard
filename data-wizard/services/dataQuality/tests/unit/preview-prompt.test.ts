/** Tests for `bun run prompt:preview` (prompt-folder plan). */
import { expect, test } from "bun:test";

test("the preview prints the evaluation message, a fix message, and the output schema for the example table", async () => {
  const process = Bun.spawn(["bun", "run", "prompt:preview"], { cwd: new URL("../../", import.meta.url).pathname, stdout: "pipe", stderr: "pipe" });
  const [output, code] = await Promise.all([new Response(process.stdout).text(), process.exited]);
  expect(code).toBe(0);
  expect(output).toContain("=== Evaluation message");
  expect(output).toContain('Evaluate the data quality of table "employee"."messy".');
  expect(output).toContain("=== Fix message");
  expect(output).toContain("Your reply could not be used:");
  expect(output).toContain("=== Output schema");
  expect(output).toContain('"name": "data_quality_reply"');
});
