# Data Quality Service Dev Scripts

Scripts for running the data quality service (`data-wizard/services/dataQuality`) locally. See the [service README](../../../../data-wizard/services/dataQuality/README.md) for the API.

> **Not a secure service.** No authentication (POC). Keep it on `127.0.0.1`.

| Script | What it does |
|---|---|
| `setup.sh` | Checks for Bun, creates `.env` from `.env.example` if missing, and runs `bun install --frozen-lockfile`. Safe to re-run. Called by the root `setup.sh`. |
| `run.sh` | Started in the background by the root `start.sh` (or run it yourself). Creates `.env` if missing, then starts the service with hot reload (`bun run dev`) on `DATA_QUALITY_HOST:DATA_QUALITY_PORT` (default `127.0.0.1:4004`). |

```sh
./scripts/dev/databases/setup.sh                 # data-wizard, including the data quality tables
./scripts/dev/services/users/run.sh              # users, warehouse, and agent services must be running
./scripts/dev/services/warehouse/run.sh
./scripts/dev/services/agent/run.sh
./scripts/dev/services/data-quality/setup.sh
./scripts/dev/services/data-quality/run.sh       # http://127.0.0.1:4004/data-quality/health
```

Checks use the connection owner's saved OpenRouter key and model (user settings → Open Router Key in the app).

## Dependencies
- [Bun](https://bun.sh) 1.4 or later
- The `data-wizard` database ([databases](../../databases/README.md))
- The [users](../users/README.md), [warehouse](../warehouse/README.md), and [agent](../agent/README.md) services, running
