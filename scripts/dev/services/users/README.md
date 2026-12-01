# Users Service Dev Scripts

Scripts for running the users service (`data-wizard/services/users`) locally. See the [service README](../../../../data-wizard/services/users/README.md) for the API.

| Script | What it does |
|---|---|
| `setup.sh` | Checks for Bun, creates `.env` from `.env.example` if missing, replaces the placeholder `AGENT_SETTINGS_ENCRYPTION_KEY` in `.env` with a random key (once; an existing key is never changed, since that would make saved OpenRouter keys unreadable), and runs `bun install --frozen-lockfile`. Safe to re-run. Called by the root `setup.sh`. |
| `run.sh` | Started in the background by the root `start.sh` (or run it yourself). Creates `.env` if missing, then starts the service with hot reload (`bun run dev`) on `USERS_HOST:USERS_PORT` (default `127.0.0.1:4001`). |

```sh
./scripts/dev/databases/setup.sh        # the data-wizard database must be running
./scripts/dev/services/users/setup.sh
./scripts/dev/services/users/run.sh     # http://127.0.0.1:4001/users/health
```

Both scripts use `ensure_env_file` from [`../../lib/env.sh`](../../lib/env.sh).

## Dependencies
- [Bun](https://bun.sh) 1.4 or later
- The local Postgres container ([databases](../../databases/README.md))
