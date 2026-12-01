# Transform Service Dev Scripts

Scripts for running the transform service (`data-wizard/services/transform`) locally. See the [service README](../../../../data-wizard/services/transform/README.md) for the API.

> **Not a secure service.** No authentication (POC). Keep it on `127.0.0.1`.

| Script | What it does |
|---|---|
| `setup.sh` | Checks for Bun, creates `.env` from `.env.example` if missing, and runs `bun install --frozen-lockfile`. Safe to re-run. Called by the root `setup.sh`. |
| `run.sh` | Started in the background by the root `start.sh` (or run it yourself). Creates `.env` if missing, then starts the service with hot reload (`bun run dev`) on `TRANSFORM_HOST:TRANSFORM_PORT` (default `127.0.0.1:4005`). |

```sh
./scripts/dev/databases/setup.sh                 # data-wizard, including the transform tables
./scripts/dev/services/users/run.sh              # users, warehouse, agent, and data quality services must be running
./scripts/dev/services/warehouse/run.sh
./scripts/dev/services/agent/run.sh
./scripts/dev/services/data-quality/run.sh
./scripts/dev/services/transform/setup.sh
./scripts/dev/services/transform/run.sh          # http://127.0.0.1:4005/transform/health
```

Fixes use the connection owner's saved OpenRouter key and model (user settings → Open Router Key in the app). The warehouse service calls this service for `view=virtual` reads; it starts earlier and stays healthy without it.

## Dependencies
- [Bun](https://bun.sh) 1.4 or later
- The `data-wizard` database ([databases](../../databases/README.md))
- The [users](../users/README.md), [warehouse](../warehouse/README.md), [agent](../agent/README.md), and [data quality](../data-quality/README.md) services, running
