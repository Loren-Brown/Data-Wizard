/** Tests for session personas: Gandolf (default) and the Inspector (agent plan + data quality plan case 24). */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { assistantMessage, functionCall } from "@openai/agents/testing";
import { GANDOLF_INSTRUCTIONS } from "../../src/agent/instructions.ts";
import { INSPECTOR_INSTRUCTIONS } from "../../src/agent/inspector.ts";
import { CONNECTION } from "../helpers/fakes.ts";
import { call, createSession, isType, openChat, startHarness, type Harness } from "../helpers/harness.ts";

let harness: Harness;

beforeEach(() => {
  harness = startHarness({ maxTurns: 1, inspectorMaxTurns: 4 });
});

afterEach(async () => {
  await harness.stop();
});

describe("personas", () => {
  test("24. persona inspector is returned and its runs use the Inspector instructions", async () => {
    const created = await call(harness, "POST", "/agent/session", { warehouseConnectionId: CONNECTION.id, persona: "inspector" });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ persona: "inspector" });

    harness.model.enqueue([assistantMessage('{"columns":[]}')]);
    const chat = await openChat(harness, (created.body as { sessionId: string }).sessionId);
    chat.send({ type: "message", text: "Check movie.ratings" });
    expect(await chat.waitFor(isType("done"))).toMatchObject({ finalOutput: '{"columns":[]}' });
    expect(harness.model.lastCall?.request.systemInstructions).toBe(INSPECTOR_INSTRUCTIONS);
  });

  test("24. leaving persona out keeps Gandolf", async () => {
    harness.model.enqueue([assistantMessage("Hmph.")]);
    const chat = await openChat(harness, await createSession(harness, CONNECTION.id));
    chat.send({ type: "message", text: "hello" });
    await chat.waitFor(isType("done"));
    expect(harness.model.lastCall?.request.systemInstructions).toBe(GANDOLF_INSTRUCTIONS);
  });

  test("24. an unknown persona is 400 naming the field", async () => {
    const result = await call(harness, "POST", "/agent/session", { warehouseConnectionId: CONNECTION.id, persona: "wizard" });
    expect(result.status).toBe(400);
    expect((result.body as { error: { field?: string } }).error.field).toBe("persona");
  });

  test("24. the Inspector gets its own turn limit (more than Gandolf's)", async () => {
    // Gandolf (maxTurns 1) can't finish a tool call plus an answer...
    harness.model.enqueue([functionCall("getData", { sql: "SELECT 1" }, { callId: "g1" })]);
    const gandolf = await openChat(harness, await createSession(harness, CONNECTION.id));
    gandolf.send({ type: "message", text: "count" });
    expect(await gandolf.waitFor(isType("error"))).toMatchObject({ error: "max_turns_exceeded" });

    // ...the Inspector (inspectorMaxTurns 4) can.
    harness.model.enqueue([functionCall("getData", { sql: "SELECT 1" }, { callId: "i1" })], [assistantMessage("{}")]);
    const inspector = await openChat(harness, await createSession(harness, CONNECTION.id, "inspector"));
    inspector.send({ type: "message", text: "count" });
    expect(await inspector.waitFor(isType("done"))).toMatchObject({ finalOutput: "{}" });
  });
});
