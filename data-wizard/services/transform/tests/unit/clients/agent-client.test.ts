/**
 * Tests for the agent client's conversation (create session, chat socket,
 * send, abort). A fake agent service (a local Bun.serve with a WebSocket)
 * stands in for the real one: no network beyond 127.0.0.1, no model.
 *
 * Covers the stuck-fix bug: when the fix timeout aborted a repair attempt, an
 * earlier attempt's abort handler cleared the waiting reply, so the attempt
 * never settled and the fixer's "fix in progress" guard was never released.
 */
import { afterEach, expect, test } from "bun:test";
import type { Server } from "bun";
import { ConversationAbortedError, createHttpAgentClient, type AgentConversation } from "../../../src/clients/agent-client.ts";

/** A frame the fake agent sends back, or null to stay silent (a slow model). */
type Answer = { type: "done"; finalOutput: string } | null;

/** The fake agent service and what it received. */
interface FakeAgent {
  server: Server<undefined>;
  /** Types of every frame the client sent on the socket, in order. */
  received: string[];
}

let fake: FakeAgent | null = null;

afterEach(async () => {
  await fake?.server.stop(true);
  fake = null;
});

/**
 * Starts a fake agent service. It creates session "s1", sends `ready` when the
 * socket opens, answers the n-th message with `answer(n)` (1-based), and
 * answers every `cancel` with `cancelled`, like the real service.
 * @param answer - Reply for each message, by its number.
 */
function startFakeAgent(answer: (messageNumber: number) => Answer): FakeAgent {
  const received: string[] = [];
  let messages = 0;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request, bunServer) {
      const { pathname } = new URL(request.url);
      if (request.method === "POST" && pathname === "/agent/session") return Response.json({ sessionId: "s1" }, { status: 201 });
      if (pathname.endsWith("/socket") && bunServer.upgrade(request, { data: undefined })) return undefined;
      return new Response(null, { status: 204 });
    },
    websocket: {
      open(socket) {
        socket.send(JSON.stringify({ type: "ready" }));
      },
      message(socket, raw) {
        const frame = JSON.parse(String(raw)) as { type: string };
        received.push(frame.type);
        if (frame.type === "message") {
          messages += 1;
          const reply = answer(messages);
          if (reply !== null) socket.send(JSON.stringify(reply));
        }
        if (frame.type === "cancel") socket.send(JSON.stringify({ type: "cancelled" }));
      },
    },
  });
  fake = { server, received };
  return fake;
}

/**
 * Opens a conversation with the fake agent.
 * @param agent - The fake agent service.
 * @param signal - The fix's abort signal.
 */
async function converse(agent: FakeAgent, signal: AbortSignal): Promise<AgentConversation> {
  const client = createHttpAgentClient({ baseUrl: agent.server.url.toString().replace(/\/$/, ""), timeoutMs: 2000 });
  return client.startConversation("conn-1", signal);
}

/**
 * Describes how a promise settles, or "pending" if it hasn't within the wait.
 * Keeps a hung promise from hanging the test.
 * @param promise - Promise to watch.
 * @param waitMs - How long to wait.
 */
async function settled(promise: Promise<unknown>, waitMs = 1000): Promise<string> {
  return Promise.race([
    promise.then(
      () => "resolved",
      (error: unknown) => (error instanceof ConversationAbortedError ? "aborted" : `rejected: ${String(error)}`),
    ),
    Bun.sleep(waitMs).then(() => "pending"),
  ]);
}

/**
 * Waits until the fake agent has received the given number of `cancel` frames
 * (or a short time passes), then returns how many it received.
 * @param agent - The fake agent service.
 * @param count - Cancels to wait for.
 */
async function cancelsReceived(agent: FakeAgent, count: number): Promise<number> {
  for (let tries = 0; tries < 20 && agent.received.filter((type) => type === "cancel").length < count; tries += 1) await Bun.sleep(25);
  await Bun.sleep(50); // let any extra cancel arrive too
  return agent.received.filter((type) => type === "cancel").length;
}

test("an abort during a repair attempt rejects that attempt (the stuck-fix bug)", async () => {
  const agent = startFakeAgent((n) => (n === 1 ? { type: "done", finalOutput: "first reply" } : null));
  const controller = new AbortController();
  const conversation = await converse(agent, controller.signal);

  expect((await conversation.send("fix prompt", controller.signal)).text).toBe("first reply");
  const repair = conversation.send("repair prompt", controller.signal);
  controller.abort();

  expect(await settled(repair)).toBe("aborted");
  await conversation.close();
});

test("an abort during the first attempt rejects it and sends one cancel", async () => {
  const agent = startFakeAgent(() => null);
  const controller = new AbortController();
  const conversation = await converse(agent, controller.signal);

  const first = conversation.send("fix prompt", controller.signal);
  controller.abort();

  expect(await settled(first)).toBe("aborted");
  expect(await cancelsReceived(agent, 1)).toBe(1);
  await conversation.close();
});

test("an abort after several attempts sends exactly one cancel", async () => {
  const agent = startFakeAgent((n) => (n <= 2 ? { type: "done", finalOutput: `reply ${String(n)}` } : null));
  const controller = new AbortController();
  const conversation = await converse(agent, controller.signal);

  await conversation.send("fix prompt", controller.signal);
  await conversation.send("repair 1", controller.signal);
  const third = conversation.send("repair 2", controller.signal);
  controller.abort();

  expect(await settled(third)).toBe("aborted");
  expect(await cancelsReceived(agent, 1)).toBe(1);
  await conversation.close();
});

test("each attempt of a normal conversation resolves with its own reply", async () => {
  const agent = startFakeAgent((n) => ({ type: "done", finalOutput: `reply ${String(n)}` }));
  const controller = new AbortController();
  const conversation = await converse(agent, controller.signal);

  expect((await conversation.send("fix prompt", controller.signal)).text).toBe("reply 1");
  expect((await conversation.send("repair 1", controller.signal)).text).toBe("reply 2");
  expect((await conversation.send("repair 2", controller.signal)).text).toBe("reply 3");
  expect(agent.received.filter((type) => type === "cancel")).toEqual([]);
  await conversation.close();
});

test("a send after the abort rejects straight away", async () => {
  const agent = startFakeAgent((n) => ({ type: "done", finalOutput: `reply ${String(n)}` }));
  const controller = new AbortController();
  const conversation = await converse(agent, controller.signal);

  controller.abort();
  expect(await settled(conversation.send("fix prompt", controller.signal))).toBe("aborted");
  await conversation.close();
});
