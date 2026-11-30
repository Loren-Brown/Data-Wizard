# Dev Scripts

Local development scripts, one folder per component. The root [`SETUP.sh`](../../SETUP.sh) runs every component's `setup.sh` in dependency order, then starts everything:

```sh
./SETUP.sh               # set up everything, then start it (re-running setup resets local state)
./SETUP.sh --start-only  # start everything without re-running setup (keeps database data)
./SETUP.sh --no-start    # set up only
./SETUP.sh --list        # show the setup steps and start order
```

```mermaid
flowchart LR
  setup["setup.sh steps<br/>(databases → services → frontend)"] --> users["users run.sh<br/>background"]
  users -- "/users/health 200" --> wh["warehouse run.sh<br/>background"]
  wh -- "/warehouse/health 200" --> fe["frontend run.sh<br/>prints to the terminal"]
  fe -- "Ctrl+C" --> stop["stop every started process"]
```

| Order | Step | What it sets up | Docs |
|---|---|---|---|
| 1 | `databases/setup.sh` | Postgres container with `data-wizard` and `demo-warehouse` (needs Docker Desktop running) | [databases](databases/README.md) |
| 2 | `services/users/setup.sh` | Users service dependencies and `.env` | [users](services/users/README.md) |
| 3 | `services/warehouse/setup.sh` | Warehouse service dependencies and `.env` | [warehouse](services/warehouse/README.md) |
| 4 | `frontend/setup.sh` | `data-wizard/app` dependencies and `.env` | [frontend](frontend/README.md) |

Backend services go between the databases and the frontend, under `services/<name>/`.

## Starting

After setup (or with `--start-only`), `SETUP.sh` starts:
1. Each backend service in `SERVICES`, in order, in the background. Output goes to `.dev-logs/<service>.log` in the repo root (git-ignored). The script waits up to 30 seconds for the service's health endpoint to return `200` before starting the next one. The host and port come from the service's `.env`, then `.env.example`.
2. The frontend (`FRONTEND_RUN`), whose output goes to the terminal.

**Ctrl+C** (or closing the terminal) stops the frontend and every service the script started. Each runs in its own process group, so the whole group stops: `run.sh`, `bun`, and the server.

**Startup errors:**
- If something already answers on a service's health URL (e.g. it's already running in another terminal), the script stops before starting anything new.
- If a service exits, or isn't healthy in time, the script prints the end of its log and stops what it already started. A users service whose database is down answers `503`, so it fails this check.

To run the parts separately instead, start each in its own terminal: `services/users/run.sh`, `services/warehouse/run.sh`, then `frontend/run.sh`.

## Checks

`SETUP.sh` stops at the first failing setup step. It also refuses to run if:
- any `scripts/dev/**/setup.sh` is missing from `STEPS`;
- any `scripts/dev/**/run.sh` is missing from `SERVICES` or `FRONTEND_RUN`;
- a listed script doesn't exist.

That way a new component can't be left out.

## Adding a component
1. Add `scripts/dev/<area>/<name>/setup.sh` (plus `run.sh` if it runs a process).
2. Add the `setup.sh` to `STEPS` in `SETUP.sh`, in dependency order.
3. For a backend service, add its `run.sh` to `SERVICES` as `"run script|service dir|HOST var|PORT var|health path"`, in start order.
4. Add a row to the table above.

## Shared helpers

[`lib/env.sh`](lib/env.sh), sourced by the setup and run scripts and by `SETUP.sh`:

| Function | Purpose |
|---|---|
| `ensure_env_file <dir>` | Copies `<dir>/.env.example` to `<dir>/.env` if `.env` is missing; never overwrites |
| `load_env_files <file>...` | Exports `KEY=VALUE` pairs. Earlier files win, and the shell wins over all, so pass `.env .env.example` |
