/** Tests for the in-memory mock agent client. */
import { expect, test } from "bun:test";
import { createMockAgentClient } from "../mock-agent-client.ts";

test("the mock reports the agent service and its dependencies as healthy", async () => {
  expect(await createMockAgentClient().checkHealth()).toEqual({
    status: "ok",
    usersService: "ok",
    warehouseService: "ok",
  });
});
