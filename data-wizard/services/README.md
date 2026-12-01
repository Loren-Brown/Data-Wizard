# Services

Backend services for Data Wizard. Each one lives in its own folder and is deployable on its own, with its own `.env.example`, tests, and dev scripts in `scripts/dev/services/<name>/`.

| Service | Port | Purpose | Docs |
|---|---|---|---|
| `users` | 4001 | User lookup, UI preferences, warehouse connections, agent settings (encrypted key and model) | [users](users/README.md) |
| `warehouse` | 4002 | Read-only warehouse inspection: list, describe, sample, plus the virtual warehouse (`view=virtual`) and a read-only check of virtual queries (uses `users` for connections and `transform` for virtual tables) | [warehouse](warehouse/README.md) |
| `agent` | 4003 | Gandolf, the data-readiness agent: WebSocket chat, internal MCP tools, models through OpenRouter (uses `users` and `warehouse`). The `inspector` and `transformer` personas serve other services. | [agent](agent/README.md) |
| `dataQuality` | 4004 | Column data quality checks through the agent's Inspector, scored 0–5 and stored in `data-wizard`. Each prompt carries a sample and ready-made queries, with structured output, and wide tables run as parallel batches (uses `users`, `warehouse`, `agent`) | [data quality](dataQuality/README.md) |
| `transform` | 4005 | Fixes data quality issues with virtual tables (read-only `SELECT`s with macros), as drafts to approve or roll back, stored in `data-wizard`, served as `<table>_virtual` through the warehouse service's `view=virtual`, and exported as SQL or dbt (uses `users`, `warehouse`, `dataQuality`, `agent`) | [transform](transform/README.md) |

> **None of these services is secure.** Data Wizard is a proof of concept: there is no authentication or authorization between the app and the services, or between services. Run them only on a developer machine, bound to `127.0.0.1`.
