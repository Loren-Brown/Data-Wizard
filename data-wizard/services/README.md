# Services

Backend services for Data Wizard. Each one lives in its own folder and is deployable on its own, with its own `.env.example`, tests, and dev scripts in `scripts/dev/services/<name>/`.

| Service | Port | Purpose | Docs |
|---|---|---|---|
| `users` | 4001 | User lookup, UI preferences, warehouse connections | [users](users/README.md) |
| `warehouse` | 4002 | Read-only warehouse inspection: list, describe, sample (uses `users` for connections) | [warehouse](warehouse/README.md) |
