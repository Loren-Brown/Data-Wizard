# Agent Service Dev Scripts

Scripts for running the agent service (`data-wizard/services/agent`) locally. See the [service README](../../../../data-wizard/services/agent/README.md) for the API and the WebSocket chat protocol.

| Script | What it does |
|---|---|
| `setup.sh` | Checks for Bun, creates `.env` from `.env.example` if missing, and runs `bun install --frozen-lockfile`. Safe to re-run. Called by the root `setup.sh`. |
| `run.sh` | Started in the background by the root `start.sh` (or run it yourself). Creates `.env` if missing, then starts the service with hot reload (`bun run dev`) on `AGENT_HOST:AGENT_PORT` (default `127.0.0.1:4003`). |
| `chat.ts` | Manual check from the terminal: `bun scripts/dev/services/agent/chat.ts <warehouseConnectionId>` creates a session, opens the chat socket, and sends each line you type. `/cancel`, `/history`, and `/quit` (deletes the session). |

```sh
./scripts/dev/services/users/run.sh        # the users and warehouse services must be running
./scripts/dev/services/warehouse/run.sh
./scripts/dev/services/agent/setup.sh
./scripts/dev/services/agent/run.sh        # http://127.0.0.1:4003/agent/health
# Save an OpenRouter key and model in the app (user settings → Open Router Key), then:
bun scripts/dev/services/agent/chat.ts 00000000-0000-4000-8000-0000000000c1
```

The demo connection's id differs after each database reset; get it from `GET http://127.0.0.1:4001/users/connections/00000000-0000-4000-8000-000000000001`.

## Dependencies
- [Bun](https://bun.sh) 1.4 or later
- The [users](../users/README.md) and [warehouse](../warehouse/README.md) services, running
- An [OpenRouter](https://openrouter.ai) API key saved in the app for the user
