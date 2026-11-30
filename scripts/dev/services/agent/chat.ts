/**
 * Command-line chat with the agent service, for manual checks:
 *   bun scripts/dev/services/agent/chat.ts <warehouseConnectionId> [agent URL]
 * Creates a session, opens the chat WebSocket, and sends each line you type.
 * Type /cancel to stop an answer, /history to print the stored history, and
 * /quit (or Ctrl-D) to delete the session and exit.
 */
import { createInterface } from "node:readline";

const [connectionId, baseUrl = "http://127.0.0.1:4003"] = process.argv.slice(2);
if (connectionId === undefined) {
  console.error("Usage: bun scripts/dev/services/agent/chat.ts <warehouseConnectionId> [agent URL]");
  process.exit(1);
}

/** Server frames this script prints. */
interface Frame {
  type: string;
  text?: string;
  name?: string;
  arguments?: string;
  output?: string;
  error?: string;
  message?: string;
  model?: string;
}

const created = await fetch(`${baseUrl}/agent/session`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ warehouseConnectionId: connectionId }),
});
if (created.status !== 201) {
  console.error(`Could not create a session (${String(created.status)}): ${await created.text()}`);
  process.exit(1);
}
const { sessionId } = (await created.json()) as { sessionId: string };

const socket = new WebSocket(`${baseUrl.replace(/^http/, "ws")}/agent/session/${sessionId}/socket`);
socket.addEventListener("message", (event: MessageEvent) => {
  const frame = JSON.parse(String(event.data)) as Frame;
  if (frame.type === "ready") console.log(`Connected (session ${sessionId}, model ${frame.model ?? "?"}).`);
  else if (frame.type === "text-delta") process.stdout.write(frame.text ?? "");
  else if (frame.type === "tool-call") console.log(`\n[tool] ${frame.name ?? ""} ${frame.arguments ?? ""}`);
  else if (frame.type === "tool-result") console.log(`[result] ${(frame.output ?? "").slice(0, 300)}`);
  else if (frame.type === "done") console.log("\n");
  else if (frame.type === "cancelled") console.log("\n[cancelled]");
  else if (frame.type === "error") console.log(`\n[error ${frame.error ?? ""}] ${frame.message ?? ""}`);
});
socket.addEventListener("close", (event: CloseEvent) => {
  console.log(`Socket closed (${String(event.code)} ${event.reason}).`);
});

/** Deletes the session and exits. */
async function quit(): Promise<void> {
  socket.close();
  await fetch(`${baseUrl}/agent/session/${sessionId}`, { method: "DELETE" });
  process.exit(0);
}

const lines = createInterface({ input: process.stdin });
lines.on("line", (line) => {
  const text = line.trim();
  if (text === "/quit") void quit();
  else if (text === "/cancel") socket.send(JSON.stringify({ type: "cancel" }));
  else if (text === "/history") {
    void fetch(`${baseUrl}/agent/session/${sessionId}/messages`)
      .then((response) => response.json())
      .then((body) => {
        console.log(JSON.stringify(body, null, 2));
      });
  } else if (text !== "") socket.send(JSON.stringify({ type: "message", text }));
});
lines.on("close", () => void quit());
