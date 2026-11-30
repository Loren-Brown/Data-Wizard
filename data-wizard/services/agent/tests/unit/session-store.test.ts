/** Tests for the in-memory session store (agent plan case 20). */
import { describe, expect, test } from "bun:test";
import { MemorySession, type MCPServer } from "@openai/agents";
import { createSessionStore, type AgentSession } from "../../src/session-store.ts";
import { CONNECTION, createFakeClock, LOREN_ID } from "../helpers/fakes.ts";

/**
 * Builds a bare session for store tests.
 * @param id - Session id.
 * @param now - Creation time.
 */
function session(id: string, now: number): AgentSession {
  return {
    id,
    userId: LOREN_ID,
    connection: CONNECTION,
    persona: "gandolf",
    outputSchema: null,
    model: "openai/gpt-5",
    createdAt: now,
    lastUsedAt: now,
    history: new MemorySession(),
    // The store never touches the MCP client.
    mcp: {} as MCPServer,
    description: null,
    run: null,
    socket: null,
  };
}

describe("session store", () => {
  test("add, get, and remove", () => {
    const clock = createFakeClock();
    const store = createSessionStore({ ttlMinutes: 60, now: clock.now });
    store.add(session("a", clock.now()));
    expect(store.get("a")?.id).toBe("a");
    expect(store.remove("a")?.id).toBe("a");
    expect(store.get("a")).toBeUndefined();
    expect(store.remove("a")).toBeUndefined();
  });

  test("20. a session idle longer than the TTL is removed; using it resets the timer", () => {
    const clock = createFakeClock();
    const store = createSessionStore({ ttlMinutes: 60, now: clock.now });
    const used = session("used", clock.now());
    store.add(used);
    store.add(session("idle", clock.now()));

    clock.advanceMinutes(45);
    store.touch(used);
    clock.advanceMinutes(30);

    expect(store.removeExpired().map((s) => s.id)).toEqual(["idle"]);
    expect(store.get("used")).toBeDefined();
    clock.advanceMinutes(61);
    expect(store.removeExpired().map((s) => s.id)).toEqual(["used"]);
  });

  test("20. a session with a run going never expires", () => {
    const clock = createFakeClock();
    const store = createSessionStore({ ttlMinutes: 1, now: clock.now });
    const busy = session("busy", clock.now());
    busy.run = { controller: new AbortController(), socket: { sendFrame: () => undefined, close: () => undefined } };
    store.add(busy);
    clock.advanceMinutes(10);
    expect(store.removeExpired()).toEqual([]);
  });

  test("removeAll empties the store", () => {
    const clock = createFakeClock();
    const store = createSessionStore({ ttlMinutes: 60, now: clock.now });
    store.add(session("a", clock.now()));
    store.add(session("b", clock.now()));
    expect(store.removeAll()).toHaveLength(2);
    expect(store.get("a")).toBeUndefined();
  });
});
