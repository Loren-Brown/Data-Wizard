/**
 * The agent's internal MCP tool server. `createMcpEndpoint` serves
 * `/agent/mcp/{sessionId}` with the MCP SDK's fetch-style handler; each
 * request gets a fresh `McpServer` whose tools are bound to that session's
 * warehouse. Requests must carry the internal token, so only this service's
 * own agent can call it until an external MCP interface is designed.
 */
import { timingSafeEqual } from "node:crypto";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { errorBody, HttpError, respond } from "../http.ts";
import { getData, getTableSchema, type ToolContext } from "./tools.ts";

/** Header carrying the internal token. */
export const INTERNAL_TOKEN_HEADER = "x-agent-internal-token";

/** Name the agent sees for this tool server. */
export const MCP_SERVER_NAME = "data-wizard-warehouse";

/** Tool names, as the model sees them. */
export const TOOL_NAMES = ["getTableSchema", "getData"] as const;

/**
 * Wraps tool text in an MCP tool result.
 * @param text - Tool output.
 */
const textResult = (text: string) => ({ content: [{ type: "text" as const, text }] });

/**
 * Creates an MCP server whose tools use one session's context.
 * @param context - The session's tool context.
 */
export function createToolServer(context: ToolContext): McpServer {
  const server = new McpServer({ name: MCP_SERVER_NAME, version: "0.1.0" });
  server.registerTool(
    "getTableSchema",
    {
      description:
        "Returns the columns (name, type, nullable, primary key) of one table or view in the user's warehouse. " +
        "Names are case-sensitive. An unknown table returns the list of tables.",
      inputSchema: z.object({
        schema: z.string().min(1).describe("Schema name, e.g. movie"),
        table: z.string().min(1).describe("Table or view name, e.g. ratings"),
      }),
      annotations: { readOnlyHint: true },
    },
    async (args) => textResult(await getTableSchema(context, args)),
  );
  server.registerTool(
    "getData",
    {
      description:
        "Runs one read-only SQL query (a single SELECT, VALUES, or TABLE query; Postgres syntax) against the " +
        "user's warehouse and returns the rows as JSON. Results are capped; prefer aggregates over raw rows.",
      inputSchema: z.object({ sql: z.string().min(1).describe("One read-only SQL query") }),
      annotations: { readOnlyHint: true },
    },
    async (args) => textResult(await getData(context, args)),
  );
  return server;
}

/**
 * Compares two strings in constant time.
 * @param given - Value from the request.
 * @param expected - The real token.
 */
function sameToken(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Options for {@link createMcpEndpoint}. */
export interface McpEndpointOptions {
  /** Random token created at startup. */
  internalToken: string;
  /**
   * Returns the tool context for a session id, or `undefined` when the
   * session does not exist.
   */
  contextFor: (sessionId: string) => ToolContext | undefined;
  /** CORS headers for error responses. */
  cors: Record<string, string>;
}

/** Serves MCP requests for `/agent/mcp/{sessionId}`. */
export interface McpEndpoint {
  handle(request: Request, sessionId: string): Promise<Response>;
  close(): Promise<void>;
}

/**
 * Creates the internal MCP endpoint.
 * @param options - Token, session lookup, and CORS headers.
 */
export function createMcpEndpoint(options: McpEndpointOptions): McpEndpoint {
  // The session id is the last path segment; it was checked before the
  // handler runs, so a missing context here is a race with deletion.
  const handler = createMcpHandler((ctx) => {
    const sessionId = new URL(ctx.requestInfo?.url ?? "http://local/").pathname.split("/").pop() ?? "";
    const context = options.contextFor(sessionId);
    if (!context) throw new Error("Session ended");
    return createToolServer(context);
  });

  return {
    async handle(request, sessionId) {
      const token = request.headers.get(INTERNAL_TOKEN_HEADER) ?? "";
      if (!sameToken(token, options.internalToken)) {
        const error = new HttpError(401, "unauthorized", "The MCP endpoint is internal");
        return respond(401, errorBody(error), options.cors);
      }
      if (!options.contextFor(sessionId)) {
        return respond(404, errorBody(new HttpError(404, "not_found", "Session not found")), options.cors);
      }
      return handler.fetch(request);
    },
    close: () => handler.close(),
  };
}
