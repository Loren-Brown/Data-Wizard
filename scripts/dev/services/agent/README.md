# Agent Service Chat Tool

`chat.ts` is a manual check for the agent service (`data-wizard/services/agent`) from the terminal. It creates a session, opens the chat socket, and sends each line you type. See the [service README](../../../../data-wizard/services/agent/README.md) for the API and the WebSocket chat protocol.

| Command | Effect |
|---|---|
| `/cancel` | Stops the current answer |
| `/history` | Prints the stored history |
| `/quit` | Deletes the session and exits |

```sh
bun start        # from the repository root: database, every service, and the app
# Save an OpenRouter key and model in the app (user settings → Open Router Key), then:
bun scripts/dev/services/agent/chat.ts 00000000-0000-4000-8000-0000000000c1
```

The argument is a warehouse connection id. The demo connection's id changes after each `bun reset`; get it from `GET http://127.0.0.1:4001/users/connections/00000000-0000-4000-8000-000000000001`.

## Dependencies
- [Bun](https://bun.sh) 1.4 or later
- The users, warehouse, and agent services, running (`bun start`)
- An [OpenRouter](https://openrouter.ai) API key saved in the app for the user
