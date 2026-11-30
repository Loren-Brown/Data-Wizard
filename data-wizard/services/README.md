# Services

Backend services for Data Wizard. Each one lives in its own folder and is deployable on its own, with its own `.env.example`, tests, and dev scripts in `scripts/dev/services/<name>/`.

| Service | Port | Purpose | Docs |
|---|---|---|---|
| `users` | 4001 | User lookup, UI preferences, warehouse connections, agent settings (encrypted key and model) | [users](users/README.md) |
| `warehouse` | 4002 | Read-only warehouse inspection: list, describe, sample (uses `users` for connections) | [warehouse](warehouse/README.md) |
| `agent` | 4003 | Gandolf, the data-readiness agent: WebSocket chat, internal MCP tools, models through OpenRouter (uses `users` and `warehouse`) | [agent](agent/README.md) |
