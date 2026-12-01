/** Tests for session personas: Gandolf (default) and the Inspector (agent plan + data quality plan case 24). */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { assistantMessage, functionCall } from "@openai/agents/testing";
import { GANDOLF_INSTRUCTIONS } from "../../src/agent/instructions.ts";
import { INSPECTOR_INSTRUCTIONS } from "../../src/agent/inspector.ts";
import { TRANSFORMER_INSTRUCTIONS } from "../../src/agent/transformer.ts";
import { CONNECTION } from "../helpers/fakes.ts";
import { call, createSession, isType, openChat, startHarness, type Harness } from "../helpers/harness.ts";

let harness: Harness;

beforeEach(() => {
  harness = startHarness({ maxTurns: 1, inspectorMaxTurns: 4, transformerMaxTurns: 3 });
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

/** A small structured-output schema for the tests. */
const OUTPUT_SCHEMA = {
  name: "quality_reply",
  schema: {
    type: "object",
    properties: { ok: { type: "boolean" } },
    required: ["ok"],
    additionalProperties: false,
  },
};

describe("Inspector speed-ups (speed-up plan)", () => {
  test("the Inspector turns on parallel tool calls; Gandolf does not", async () => {
    harness.model.enqueue([assistantMessage("{}")]);
    const inspector = await openChat(harness, await createSession(harness, CONNECTION.id, "inspector"));
    inspector.send({ type: "message", text: "check" });
    await inspector.waitFor(isType("done"));
    expect(harness.model.lastCall?.request.modelSettings.parallelToolCalls).toBe(true);

    harness.model.enqueue([assistantMessage("Hmph.")]);
    const gandolf = await openChat(harness, await createSession(harness, CONNECTION.id));
    gandolf.send({ type: "message", text: "hello" });
    await gandolf.waitFor(isType("done"));
    expect(harness.model.lastCall?.request.modelSettings.parallelToolCalls).toBeUndefined();
  });

  test("an outputSchema becomes the Inspector's strict json_schema output type, sent back as JSON text", async () => {
    const created = await call(harness, "POST", "/agent/session", {
      warehouseConnectionId: CONNECTION.id,
      persona: "inspector",
      outputSchema: OUTPUT_SCHEMA,
    });
    expect(created.status).toBe(201);

    harness.model.enqueue([assistantMessage('{"ok":true}')]);
    const chat = await openChat(harness, (created.body as { sessionId: string }).sessionId);
    chat.send({ type: "message", text: "check" });
    const done = await chat.waitFor(isType("done"));
    expect(JSON.parse((done as { finalOutput: string }).finalOutput)).toEqual({ ok: true });
    const outputType: unknown = harness.model.lastCall?.request.outputType;
    expect(outputType).toEqual({
      type: "json_schema",
      name: OUTPUT_SCHEMA.name,
      strict: true,
      schema: OUTPUT_SCHEMA.schema,
    });
  });

  test("without an outputSchema the Inspector's output stays text", async () => {
    harness.model.enqueue([assistantMessage("{}")]);
    const chat = await openChat(harness, await createSession(harness, CONNECTION.id, "inspector"));
    chat.send({ type: "message", text: "check" });
    await chat.waitFor(isType("done"));
    expect(harness.model.lastCall?.request.outputType).toBe("text");
  });

  test("done carries the run's usage", async () => {
    harness.model.enqueue([functionCall("getData", { sql: "SELECT 1" }, { callId: "u1" })], [assistantMessage("{}")]);
    const chat = await openChat(harness, await createSession(harness, CONNECTION.id, "inspector"));
    chat.send({ type: "message", text: "check" });
    const done = (await chat.waitFor(isType("done"))) as { usage?: { requests: number; inputTokens: number; outputTokens: number } };
    expect(done.usage).toBeDefined();
    expect(done.usage?.requests).toBe(2);
    expect(typeof done.usage?.inputTokens).toBe("number");
    expect(typeof done.usage?.outputTokens).toBe("number");
  });

  test.each([
    ["with persona gandolf", { persona: "gandolf", outputSchema: OUTPUT_SCHEMA }],
    ["without a persona", { outputSchema: OUTPUT_SCHEMA }],
    ["that is not an object", { persona: "inspector", outputSchema: "nope" }],
    ["without a schema object", { persona: "inspector", outputSchema: { name: "x", schema: [] } }],
    ["with a bad name", { persona: "inspector", outputSchema: { name: "bad name!", schema: OUTPUT_SCHEMA.schema } }],
    ["with an unknown field", { persona: "inspector", outputSchema: { ...OUTPUT_SCHEMA, strict: false } }],
    [
      "that is too large",
      { persona: "inspector", outputSchema: { name: "big", schema: { type: "object", description: "x".repeat(40_000) } } },
    ],
  ])("an outputSchema %s is 400 naming the field", async (_label, extra) => {
    const result = await call(harness, "POST", "/agent/session", { warehouseConnectionId: CONNECTION.id, ...extra });
    expect(result.status).toBe(400);
    expect((result.body as { error: { field?: string } }).error.field).toBe("outputSchema");
  });
});

describe("the transformer persona (transform service plan)", () => {
  test("runs with the transformer instructions, parallel tool calls, and an outputSchema", async () => {
    const created = await call(harness, "POST", "/agent/session", {
      warehouseConnectionId: CONNECTION.id,
      persona: "transformer",
      outputSchema: OUTPUT_SCHEMA,
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ persona: "transformer" });

    harness.model.enqueue([assistantMessage('{"ok":true}')]);
    const chat = await openChat(harness, (created.body as { sessionId: string }).sessionId);
    chat.send({ type: "message", text: "fix employee.messy" });
    expect(JSON.parse(((await chat.waitFor(isType("done"))) as { finalOutput: string }).finalOutput)).toEqual({ ok: true });
    const request = harness.model.lastCall?.request;
    expect(request?.systemInstructions).toBe(TRANSFORMER_INSTRUCTIONS);
    expect(request?.modelSettings.parallelToolCalls).toBe(true);
    const outputType: unknown = request?.outputType;
    expect(outputType).toMatchObject({ type: "json_schema", name: OUTPUT_SCHEMA.name, strict: true });
  });

  test("gets its own turn limit", async () => {
    // transformerMaxTurns is 3 in this harness: two tool calls and an answer fit, a fourth turn doesn't.
    harness.model.enqueue(
      [functionCall("getData", { sql: "SELECT 1" }, { callId: "t1" })],
      [functionCall("getData", { sql: "SELECT 2" }, { callId: "t2" })],
      [assistantMessage("{}")],
    );
    const chat = await openChat(harness, await createSession(harness, CONNECTION.id, "transformer"));
    chat.send({ type: "message", text: "fix" });
    expect(await chat.waitFor(isType("done"))).toMatchObject({ finalOutput: "{}" });
  });

  test("its instructions describe writing SELECT templates and testing them", () => {
    expect(TRANSFORMER_INSTRUCTIONS).toContain("SELECT");
    expect(TRANSFORMER_INSTRUCTIONS).toContain("getData");
    expect(TRANSFORMER_INSTRUCTIONS).toContain("JSON");
  });
});
