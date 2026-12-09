# Agent Service

**Gandolf**, a snarky but helpful wizard who judges whether warehouse data is ready to be loaded into an analytics platform. Built with the OpenAI Agents SDK (`@openai/agents`), with models reached through **OpenRouter**. Each user brings their own key ("BYOA"): it's saved, encrypted, by the users service, and read again for every run.

- **WebSocket chat**, one socket per session, streaming text, tool calls, and tool results.
- **Internal MCP tools** (`getTableSchema`, `getData`) on a real MCP server inside the service, bound to each session's warehouse.
- **Read-only SQL** with layered protections: one wrapped query, a read-only transaction, a statement timeout, and row and output caps.

```mermaid
flowchart LR
  C[Client: app or chat.ts] -- "REST: create / history / delete" --> A
  C <-- "WebSocket chat frames" --> A
  subgraph A[agent service :4003]
    S[Sessions<br/>in memory] --> R[Runner + Gandolf<br/>Agents SDK]
    R -- "MCP client (loopback, internal token)" --> M["MCP server<br/>/agent/mcp/{sessionId}"]
  end
  R -- "key + model per run" --> U[users service :4001]
  R -- Chat Completions --> O[OpenRouter]
  M -- getTableSchema --> W[warehouse service :4002]
  M -- "getData (read only)" --> WH[(warehouse)]
```

## API

The full contract is in [openapi.yaml](openapi.yaml) (OpenAPI 3.1.0). A unit test fails if the spec and the route table ever disagree.

| Method | Path | Success |
|---|---|---|
| GET | `/agent/health` | `200 {status, usersService, warehouseService}`, or `503` when either is unreachable. Never calls the model API. |
| POST | `/agent/session` | `201 {sessionId, warehouseConnectionId, persona, model, createdAt}` for body `{warehouseConnectionId, persona?, outputSchema?}` (`outputSchema`: Inspector and transformer only, see below) |
| GET | `/agent/session/{sessionId}/socket` | `101` WebSocket upgrade (chat protocol below) |
| GET | `/agent/session/{sessionId}/messages` | `200 {messages: ChatMessage[]}`, to redraw the chat |
| DELETE | `/agent/session/{sessionId}` | `204`. Stops any run, closes the socket (4001), closes the session's MCP client. |
| POST / GET / DELETE | `/agent/mcp/{sessionId}` | **Internal.** MCP Streamable HTTP for the session's tools; `401` without the internal token. |

Creating a session looks up the connection through the users service, checks that it's Postgres, and checks that its owner has a saved key. The failures are:
- `404` when the connection is unknown;
- `422 warehouse_not_supported`;
- `409 agent_not_configured` when there's no saved key, or it can't be read;
- `502 users_service_unavailable`.

`ChatMessage` is `{role: "user" | "assistant", text}` or `{role: "tool", callId, name, arguments, output}`.

### WebSocket chat protocol

| Direction | `type` | Fields | Meaning |
|---|---|---|---|
| server → client | `ready` | `sessionId`, `model` | Sent on connect |
| client → server | `message` | `text` (1–32,000 characters; data quality prompts carry a data sample) | Start a run |
| client → server | `cancel` | — | Stop the current run (no-op when none) |
| server → client | `text-delta` | `text` | A chunk of Gandolf's reply |
| server → client | `tool-call` | `callId`, `name`, `arguments` | Gandolf is calling a tool |
| server → client | `tool-result` | `callId`, `name`, `output` | The tool's output (cut to 2,000 characters here; the model gets it all) |
| server → client | `done` | `finalOutput`, `usage: {requests, inputTokens, outputTokens}` | The run finished. `usage` covers every model request of the run. |
| server → client | `cancelled` | — | The run was stopped |
| server → client | `error` | `error`, `message` | `invalid_message`, `run_in_progress`, `agent_not_configured`, `invalid_api_key`, `max_turns_exceeded`, `agent_error`. The socket stays open. |

Rules:
- **Origin:** browsers don't apply CORS to WebSockets, so the upgrade checks `Origin` against `CORS_ORIGIN` (`403` otherwise). Requests with no Origin (CLI tools, tests) are allowed, the same trust level as the REST endpoints.
- **One run at a time:** a second `message` during a run gets `error run_in_progress`.
- **One socket per session:** a new socket replaces the old one, which is closed with `4000` (this covers a page refresh).
- **A run belongs to its socket:** closing it, or sending `cancel`, aborts the run, including in-flight model and tool calls.
- **Frame size:** frames over 64 KB close the socket (`1009`).
- **Close codes:** `4001` session deleted or expired, `4004` session not found.

## How it works

### Personas
- **`gandolf`** (default): the snarky wizard for chat, limited to `AGENT_MAX_TURNS` per message.
- **`inspector`**: neutral and JSON-only, for other services. The data quality service uses it to check columns. It has the same MCP tools and its own limit, `AGENT_INSPECTOR_MAX_TURNS` (default 8). Its instructions are in `src/agent/inspector.ts`:
  - the caller's message carries the table schema, a data sample, and the queries to run, so it doesn't call `getTableSchema`;
  - it runs the given queries together, adds at most one more query when needed, then answers;
  - **parallel tool calls** are on (`modelSettings.parallelToolCalls`), so the given queries go out in one model turn;
  - **structured output:** a session created with `outputSchema: {name, schema}` sets the Inspector's `outputType` to a strict `json_schema`. The model provider (OpenRouter) enforces the reply's shape, and `done.finalOutput` is that reply as JSON text. `outputSchema` is refused (`400`) for Gandolf, when it isn't `{name, schema}` with a valid name and an object schema, or when it is over 32,000 characters.
- **`transformer`**: neutral and JSON-only, for the transform service. It writes read-only `SELECT` templates that fix data quality issues and tests them with `getData`. It has the same MCP tools, parallel tool calls, `outputSchema` support (as for the Inspector), and its own limit, `AGENT_TRANSFORMER_MAX_TURNS` (default 10). Its instructions are in `src/agent/transformer.ts`.

### Sessions
- Sessions live in memory (`src/session-store.ts`). Each holds the connection, the SDK's `MemorySession` history, the MCP client, a cached warehouse description, the active run, and the socket. **No secret is kept.**
- A session idle for `AGENT_SESSION_TTL_MINUTES` is removed by a sweep every minute (a session with a run going is never removed). All sessions are lost on restart: the client gets `404` and creates a new one.

### Keys, models, and OpenRouter
- Before **every** run the service reads the user's model and decrypted key from the users service (`GET /users/agent-settings/{userId}/secret`), so a changed key or model applies from the next message.
- Each run gets its own `Runner` and `OpenAIProvider({ apiKey, baseURL: MODEL_API_BASE_URL, useResponses: false })`. The SDK's global default key is never set, so users never share keys.
- `MODEL_API_BASE_URL` defaults to `https://openrouter.ai/api/v1`. The Chat Completions API is used because OpenRouter serves it. Model IDs are OpenRouter IDs (`openai/gpt-5`); to call OpenAI directly, set `https://api.openai.com/v1` and use OpenAI IDs.
- **Tracing is disabled.** The SDK would otherwise send traces, with user data, to OpenAI, which would also fail with an OpenRouter key.
- The key is never logged, never sent to the client, and never included in errors. Provider error messages aren't forwarded, because some echo part of the key: a `401` or `403` becomes `invalid_api_key`, and other HTTP errors become a generic `agent_error`.

### Internal MCP tools
- `src/mcp/tools.ts` holds the tools as plain functions with no MCP or SDK types, so a later external MCP interface can reuse them unchanged.
- `src/mcp/server.ts` registers them on an `McpServer` (`@modelcontextprotocol/server` v2) and serves `/agent/mcp/{sessionId}` with the fetch-based `createMcpHandler`.
- **Tools are bound by the URL's session, never by model arguments.** The model can't point a tool at another user's warehouse: the arguments are only `{schema, table}` and `{sql}`.
- Every MCP request must carry `x-agent-internal-token`, a random value made at startup and compared in constant time.
- Each session's agent connects with the SDK's `MCPServerStreamableHttp` over loopback (`http://AGENT_HOST:AGENT_PORT`; a `0.0.0.0` bind is reached as `127.0.0.1`).

| Tool | Arguments | Returns |
|---|---|---|
| `getTableSchema` | `schema`, `table` (case-sensitive) | The columns (name, type, nullable, primary key) from the warehouse service's description, cached per session. An unknown table returns the list of tables. |
| `getData` | `sql` | `{columns, rowCount, truncated, rows}` as JSON. Errors come back as `Query failed: …` text so the model can fix its query. |

### `getData` safety (`src/sql-runner.ts`)
1. Trailing semicolons are removed, and the query is wrapped as `SELECT * FROM (\n<sql>\n) AS q LIMIT $1`. Only one SELECT, VALUES, or TABLE query fits. Postgres rejects data-modifying CTEs inside a subquery, and the bound parameter forces the extended protocol, which rejects multi-statement text. The newlines stop a trailing `--` comment from hiding the closing parenthesis.
2. It runs inside `BEGIN READ ONLY` with `SET LOCAL statement_timeout = AGENT_QUERY_TIMEOUT_MS`.
3. At most `AGENT_QUERY_ROW_LIMIT` rows are returned; one extra is read to report `truncated`. Output to the model is cut at `AGENT_TOOL_OUTPUT_MAX_CHARS`.
4. Connection errors never include the address.

The strongest extra protection, a read-only database role for warehouse connections, is a follow-up: the demo connection uses `admin`.

## Run

```sh
bun install                                              # from the repository root: dependencies and .env files
bun start                                                # the database, every service, and the app
bun run --filter './data-wizard/services/agent' dev   # or only this service: http://127.0.0.1:4003/agent/health
```

It needs the users and warehouse services. For a terminal chat, run `bun scripts/dev/services/agent/chat.ts <warehouseConnectionId>` ([chat tool](../../../scripts/dev/services/agent/README.md)). From this folder: `bun run dev` (hot reload) or `bun run start`. Both load `.env.example`, then `.env` on top. `bun run dev` (and so `bun start`) also appends its output to `logs/dev.log` in this folder, which git ignores; it keeps earlier runs, so delete the file to start fresh.

## Configuration (`.env.example`)

| Variable | Default | Meaning |
|---|---|---|
| `AGENT_HOST` / `AGENT_PORT` | `127.0.0.1` / `4003` | Bind address and port; also how the agent reaches its own MCP endpoint |
| `CORS_ORIGIN` | `http://localhost:3000` | Browser origin for CORS and the WebSocket origin check |
| `USERS_SERVICE_URL` / `WAREHOUSE_SERVICE_URL` | `http://127.0.0.1:4001` / `:4002` | Upstream services |
| `MODEL_API_BASE_URL` | `https://openrouter.ai/api/v1` | OpenAI-compatible Chat Completions API for model calls |
| `UPSTREAM_TIMEOUT_MS` | `5000` | Timeout for upstream calls and warehouse connections |
| `AGENT_MAX_TURNS` | `10` | Most model turns per message for Gandolf (`max_turns_exceeded` beyond) |
| `AGENT_INSPECTOR_MAX_TURNS` | `8` | Most model turns per message for Inspector sessions |
| `AGENT_TRANSFORMER_MAX_TURNS` | `10` | Most model turns per message for transformer sessions |
| `AGENT_SESSION_TTL_MINUTES` | `60` | Idle minutes before a session is removed |
| `AGENT_QUERY_ROW_LIMIT` / `AGENT_QUERY_TIMEOUT_MS` | `200` / `10000` | `getData` row cap and statement timeout |
| `AGENT_TOOL_OUTPUT_MAX_CHARS` | `20000` | Most characters of tool output sent to the model |
| `TEST_WAREHOUSE_ADDRESS` | demo warehouse | Integration tests only |
| `TEST_MODEL_API_KEY` / `TEST_MODEL` | blank / `openai/gpt-5-mini` | Optional live smoke test (skipped when the key is blank) |

The code has no defaults. A missing or invalid variable stops startup with an error naming it.

## Code layout

| File | Purpose |
|---|---|
| `src/server.ts` | Entry point: config, clients, OpenRouter providers, `Bun.serve` (HTTP and WebSocket), session sweep, shutdown |
| `src/app.ts` | Route table (literal segments win), CORS, errors, wiring of sessions, MCP, and sockets |
| `src/handlers/` | Health and session endpoints (create, history, socket upgrade, delete, MCP passthrough) |
| `src/session-store.ts` / `src/session-service.ts` | In-memory sessions with TTL; creating and ending sessions |
| `src/chat/` | Frame protocol, SDK event → frame mapping, Bun WebSocket handlers |
| `src/agent/` | Gandolf's instructions, agent factory, model providers, the run loop (`run-turn.ts`) |
| `src/mcp/` | Tool functions and the internal MCP server and endpoint |
| `src/sql-runner.ts` | Read-only `getData` queries |
| `src/users-client.ts` / `src/warehouse-client.ts` / `src/upstream.ts` | Upstream HTTP clients |
| `src/history.ts` | SDK items → `ChatMessage[]` |

## Tests

```sh
bun run check              # typecheck + lint + unit tests (no database, no network)
bun run test:integration   # against the running demo warehouse
bun test                   # both
```

| Suite | Needs | Covers |
|---|---|---|
| `tests/unit/` | Nothing | Config, HTTP, validation, clients, tools, session store, MCP server (the SDK's MCP client over a local server: tools, token, isolation between sessions), chat protocol, event and history mapping, and OpenAPI. Also **full runs over real HTTP and WebSocket** (`tests/helpers/harness.ts`: the app on a random port with fake upstreams and the SDK's `ScriptedModel`): streaming, tool calls through MCP, cancel, socket replacement, bad frames, history across turns, per-run key reads, error mapping, and the key never leaking. Personas (`persona.test.ts`): Inspector and transformer instructions and turn limits, parallel tool calls, `outputSchema` as a strict `json_schema` output type and its `400` cases, and `done.usage`. |
| `tests/integration/` | Postgres container | `getData` safety against `demo-warehouse` (writes, multiple statements, data-modifying CTEs, `SET`, DDL, injection through the wrapper, timeouts, row caps; row counts checked before and after), plus one end-to-end run where a scripted tool call reads the real warehouse |
| `tests/integration/live-model-smoke.test.ts` | `TEST_MODEL_API_KEY` | One real model reply through OpenRouter. Skipped when the key is blank. |

`tests/helpers/setup-env.ts` loads `.env.example`, never your `.env`.

## Dependencies

`@openai/agents` 0.22.0, `zod` 4.6.7, `@modelcontextprotocol/server` 2.4.0, and `@modelcontextprotocol/client` 2.4.0 (all approved). Dev packages match the other services. See [/DEPENDENCIES.md](../../../DEPENDENCIES.md).
