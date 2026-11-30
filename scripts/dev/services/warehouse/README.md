# Warehouse Service Dev Scripts

Scripts for running the warehouse service (`data-wizard/services/warehouse`) locally. See the [service README](../../../../data-wizard/services/warehouse/README.md) for the API.

| Script | What it does |
|---|---|
| `setup.sh` | Checks for Bun, creates `.env` from `.env.example` if missing, and runs `bun install --frozen-lockfile`. Safe to re-run. Called by the root `setup.sh`. |
| `run.sh` | Started in the background by the root `start.sh` (or run it yourself). Creates `.env` if missing, then starts the service with hot reload (`bun run dev`) on `WAREHOUSE_HOST:WAREHOUSE_PORT` (default `127.0.0.1:4002`). |

```sh
./scripts/dev/databases/setup.sh            # Postgres, including demo-warehouse
./scripts/dev/services/users/run.sh         # the users service must be running
./scripts/dev/services/warehouse/setup.sh
./scripts/dev/services/warehouse/run.sh     # http://127.0.0.1:4002/warehouse/health
```

Both scripts use `ensure_env_file` from [`../../lib/env.sh`](../../lib/env.sh).

## Dependencies
- [Bun](https://bun.sh) 1.4 or later
- The [users service](../users/README.md), running
- The local Postgres container ([databases](../../databases/README.md)) for the demo warehouse
