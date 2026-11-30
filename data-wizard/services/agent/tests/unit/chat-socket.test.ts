/** Tests for WebSocket chat with a scripted model (agent plan cases 26–35). */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { assistantMessage, functionCall, modelError, modelStreamResponder } from "@openai/agents/testing";
import { MAX_MESSAGE_CHARS } from "../../src/chat/protocol.ts";
import { call, createSession, isType, openChat, startHarness, TEST_ORIGIN, type Harness } from "../helpers/harness.ts";
import { CONNECTION, LOREN_ID, SAM_CONNECTION } from "../helpers/fakes.ts";

let harness: Harness;

beforeEach(() => {
  harness = startHarness({ maxTurns: 3 });
});

afterEach(async () => {
  await harness.stop();
});

/** A model step that waits until the run is aborted (a slow model). */
const hangUntilAborted = () =>
  modelStreamResponder((recorded) =>
    (async function* () {
      await new Promise<void>((resolve) => {
        const signal = recorded.request.signal;
        if (!signal || signal.aborted) {
          resolve();
          return;
        }
        signal.addEventListener("abort", () => {
          resolve();
        });
      });
      yield* [];
    })(),
  );

/**
 * Waits until the scripted model has been called a number of times, so a
 * cancel lands while the model is running (not before it starts).
 * @param count - Calls to wait for.
 */
async function modelCalled(count: number): Promise<void> {
  for (let i = 0; i < 100 && harness.model.calls.length < count; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe("socket upgrade", () => {
  test("26. connecting sends ready with the session id and model", async () => {
    const id = await createSession(harness, CONNECTION.id);
    const chat = await openChat(harness, id);
    expect(await chat.waitFor(isType("ready"))).toEqual({ type: "ready", sessionId: id, model: "gpt-5" });
  });

  test("26. the app's origin and no origin are allowed; another origin is 403", async () => {
    const id = await createSession(harness, CONNECTION.id);
    await (await openChat(harness, id, { Origin: TEST_ORIGIN })).waitFor(isType("ready"));
    const response = await fetch(`${harness.baseUrl}/agent/session/${id}/socket`, {
      headers: { Origin: "http://evil.example", Upgrade: "websocket", Connection: "Upgrade", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==" },
    });
    expect(response.status).toBe(403);
  });

  test("26. an unknown session is 404", async () => {
    const response = await fetch(`${harness.baseUrl}/agent/session/00000000-0000-4000-8000-0000000000aa/socket`);
    expect(response.status).toBe(404);
  });
});

describe("runs", () => {
  test("27. a text reply streams text-delta frames, then done", async () => {
    harness.model.enqueue([assistantMessage("A fine table, apprentice.")]);
    const chat = await openChat(harness, await createSession(harness, CONNECTION.id));
    chat.send({ type: "message", text: "Is movie.ratings ready?" });
    const done = await chat.waitFor(isType("done"));
    expect(done).toMatchObject({ type: "done", finalOutput: "A fine table, apprentice." });
    expect((done as { usage?: { requests: number } }).usage?.requests).toBe(1);
    const text = chat.frames.flatMap((f) => (f.type === "text-delta" ? [f.text] : [])).join("");
    expect(text).toBe("A fine table, apprentice.");
    expect(harness.modelNames.at(-1)).toBe("gpt-5");
  });

  test("28. a tool call runs through MCP: tool-call, tool-result, text, done", async () => {
    harness.model.enqueue(
      [functionCall("getData", { sql: "SELECT count(*) FROM movie.ratings" }, { callId: "c1" })],
      [assistantMessage("42 rows. Hardly a hoard.")],
    );
    const chat = await openChat(harness, await createSession(harness, CONNECTION.id));
    chat.send({ type: "message", text: "How many ratings?" });
    await chat.waitFor(isType("done"));
    const types = chat.frames.map((f) => f.type).filter((t) => t !== "text-delta");
    expect(types).toEqual(["ready", "tool-call", "tool-result", "done"]);
    expect(chat.frames.find(isType("tool-result"))).toMatchObject({ callId: "c1", name: "getData" });
    expect(harness.sql.calls).toEqual([[CONNECTION.address, "SELECT count(*) FROM movie.ratings"]]);
  });

  test("29. a second message during a run gets run_in_progress; afterwards a new message works", async () => {
    harness.model.enqueue(hangUntilAborted());
    const chat = await openChat(harness, await createSession(harness, CONNECTION.id));
    await chat.waitFor(isType("ready"));
    chat.send({ type: "message", text: "first" });
    chat.send({ type: "message", text: "second" });
    expect(await chat.waitFor(isType("error"))).toMatchObject({ error: "run_in_progress" });
    await modelCalled(1);
    chat.send({ type: "cancel" });
    await chat.waitFor(isType("cancelled"));
    harness.model.enqueue([assistantMessage("Again?")]);
    chat.send({ type: "message", text: "third" });
    expect(await chat.waitFor(isType("done"))).toMatchObject({ finalOutput: "Again?" });
  });

  test("30. cancel stops the run and sends cancelled", async () => {
    harness.model.enqueue(hangUntilAborted());
    const id = await createSession(harness, CONNECTION.id);
    const chat = await openChat(harness, id);
    chat.send({ type: "message", text: "slow question" });
    await modelCalled(1);
    chat.send({ type: "cancel" });
    await chat.waitFor(isType("cancelled"));
    expect(harness.model.lastCall?.request.signal?.aborted).toBe(true);
    expect(harness.app.store.get(id)?.run).toBeNull();
  });

  test("30. closing the socket aborts the run and releases the session", async () => {
    harness.model.enqueue(hangUntilAborted());
    const id = await createSession(harness, CONNECTION.id);
    const chat = await openChat(harness, id);
    chat.send({ type: "message", text: "slow question" });
    await modelCalled(1);
    chat.socket.close();
    await chat.closed;
    for (let i = 0; i < 40 && harness.app.store.get(id)?.run; i += 1) await new Promise((r) => setTimeout(r, 25));
    expect(harness.app.store.get(id)?.run).toBeNull();
    expect(harness.model.lastCall?.request.signal?.aborted).toBe(true);
  });

  test("30. cancel with no run going does nothing", async () => {
    const chat = await openChat(harness, await createSession(harness, CONNECTION.id));
    await chat.waitFor(isType("ready"));
    chat.send({ type: "cancel" });
    harness.model.enqueue([assistantMessage("Still here.")]);
    chat.send({ type: "message", text: "hello" });
    await chat.waitFor(isType("done"));
    expect(chat.frames.some(isType("cancelled"))).toBe(false);
  });

  test("31. a second socket replaces the first, which is closed with 4000", async () => {
    const id = await createSession(harness, CONNECTION.id);
    const first = await openChat(harness, id);
    await first.waitFor(isType("ready"));
    const second = await openChat(harness, id);
    await second.waitFor(isType("ready"));
    expect((await first.closed).code).toBe(4000);
    harness.model.enqueue([assistantMessage("Hello again.")]);
    second.send({ type: "message", text: "hi" });
    await second.waitFor(isType("done"));
  });

  test.each([
    ["bad JSON", "{nope"],
    ["an unknown type", { type: "shout" }],
    ["empty text", { type: "message", text: "" }],
    ["one character over the limit", { type: "message", text: "x".repeat(MAX_MESSAGE_CHARS + 1) }],
  ])("32. %s gets invalid_message and the socket stays open", async (_label, frame) => {
    const chat = await openChat(harness, await createSession(harness, CONNECTION.id));
    await chat.waitFor(isType("ready"));
    chat.send(frame);
    expect(await chat.waitFor(isType("error"))).toMatchObject({ error: "invalid_message" });
    expect(chat.socket.readyState).toBe(WebSocket.OPEN);
  });

  test("32. a frame over 64 KB closes the socket (1009)", async () => {
    const chat = await openChat(harness, await createSession(harness, CONNECTION.id));
    await chat.waitFor(isType("ready"));
    chat.send({ type: "message", text: "x".repeat(70_000) });
    expect((await chat.closed).code).toBe(1009);
  });
});

describe("history and keys", () => {
  test("33. history lists user, tool, and assistant entries; turn 2's input includes turn 1", async () => {
    harness.model.enqueue(
      [functionCall("getTableSchema", { schema: "movie", table: "ratings" }, { callId: "c1" })],
      [assistantMessage("Three columns.")],
      [assistantMessage("Still three.")],
    );
    const id = await createSession(harness, CONNECTION.id);
    const chat = await openChat(harness, id);
    chat.send({ type: "message", text: "Describe ratings" });
    await chat.waitFor(isType("done"));
    chat.frames.length = 0;
    chat.send({ type: "message", text: "And now?" });
    await chat.waitFor(isType("done"));

    const history = (await call(harness, "GET", `/agent/session/${id}/messages`)).body as { messages: { role: string }[] };
    expect(history.messages.map((m) => m.role)).toEqual(["user", "tool", "assistant", "user", "assistant"]);
    const lastInput = JSON.stringify(harness.model.lastCall?.request.input);
    expect(lastInput).toContain("Describe ratings");
    expect(lastInput).toContain("Three columns.");
  });

  test("34. the key is read on each run, so a changed key takes effect; each user gets their own", async () => {
    harness.model.enqueue([assistantMessage("one")], [assistantMessage("two")], [assistantMessage("sam")]);
    const chat = await openChat(harness, await createSession(harness, CONNECTION.id));
    chat.send({ type: "message", text: "1" });
    await chat.waitFor(isType("done"));
    harness.users.secrets.set(LOREN_ID, { model: "openai/gpt-5-mini", apiKey: "sk-loren-new-key" });
    chat.frames.length = 0;
    chat.send({ type: "message", text: "2" });
    await chat.waitFor(isType("done"));

    const sam = await openChat(harness, await createSession(harness, SAM_CONNECTION.id));
    sam.send({ type: "message", text: "3" });
    await sam.waitFor(isType("done"));

    expect(harness.providerKeys).toEqual(["sk-loren-secret-key", "sk-loren-new-key", "sk-sam-secret-key"]);
    expect(harness.modelNames).toEqual(["gpt-5", "openai/gpt-5-mini", "gpt-5-mini"]);
    expect(harness.users.secretCalls.filter((id) => id === LOREN_ID).length).toBeGreaterThanOrEqual(3);
  });

  test("34. the key never appears in frames, even when the provider error mentions it", async () => {
    harness.model.enqueue(modelError(Object.assign(new Error("Incorrect API key provided: sk-loren-secret-key"), { status: 401 })));
    const chat = await openChat(harness, await createSession(harness, CONNECTION.id));
    chat.send({ type: "message", text: "hi" });
    expect(await chat.waitFor(isType("error"))).toMatchObject({ error: "invalid_api_key" });
    expect(JSON.stringify(chat.frames)).not.toContain("sk-loren");
    expect(harness.loggedErrors).toEqual([]);
  });

  test("35. too many turns gives max_turns_exceeded and the session stays usable", async () => {
    // A model that calls a tool on every turn never finishes on its own.
    const loop = () => [functionCall("getData", { sql: "SELECT 1" }, { callId: `loop-${crypto.randomUUID()}` })];
    harness.model.enqueue(loop(), loop(), loop());
    const chat = await openChat(harness, await createSession(harness, CONNECTION.id));
    chat.send({ type: "message", text: "loop forever" });
    expect(await chat.waitFor(isType("error"))).toMatchObject({ error: "max_turns_exceeded" });
    expect(harness.model.remainingSteps).toBe(0);

    harness.model.enqueue([assistantMessage("Recovered.")]);
    chat.send({ type: "message", text: "hello?" });
    expect(await chat.waitFor(isType("done"))).toMatchObject({ finalOutput: "Recovered." });
  });

  test("35. a removed or unreadable saved key gives agent_not_configured", async () => {
    const chat = await openChat(harness, await createSession(harness, CONNECTION.id));
    await chat.waitFor(isType("ready"));
    harness.users.unreadable.add(LOREN_ID);
    chat.send({ type: "message", text: "hi" });
    expect(await chat.waitFor(isType("error"))).toMatchObject({ error: "agent_not_configured" });
    harness.users.unreadable.delete(LOREN_ID);
    harness.users.secrets.delete(LOREN_ID);
    chat.frames.length = 0;
    chat.send({ type: "message", text: "hi again" });
    expect(await chat.waitFor(isType("error"))).toMatchObject({ error: "agent_not_configured" });
  });
});
