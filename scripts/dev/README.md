# Dev Scripts

Local development scripts, one folder per component. Two root scripts drive them:
- [`setup.sh`](../../setup.sh) sets up (or resets) everything: it runs every component's `setup.sh` in dependency order.
- [`start.sh`](../../start.sh) starts everything: the backend services in the background, then the frontend.

[`stop.sh`](../../stop.sh) stops leftover project processes, and [`restart.sh`](../../restart.sh) runs `stop.sh`, then `start.sh`.

**Prefer containers?** `docker compose up --build` from the repository root runs everything with only Docker installed (the app on http://localhost:8080). See [docker/README.md](../../docker/README.md). It doesn't use these scripts, and the two setups don't share ports or data.

```sh
./setup.sh          # set up everything (re-running resets local state, including database data)
./setup.sh --list   # show the setup steps
./start.sh          # start everything; Ctrl+C stops it all (never resets data)
./start.sh --list   # show the start order
./stop.sh           # stop stale project processes (leftover or stuck dev servers)
./stop.sh --list    # show what would be stopped
./restart.sh        # stop.sh, then start.sh (never resets data)
```

```mermaid
flowchart LR
  setup["./setup.sh<br/>(databases → services → frontend)"] -.-> start["./start.sh"]
  start --> users["users run.sh<br/>background"]
  users -- "/users/health 200" --> wh["warehouse run.sh<br/>background"]
  wh -- "/warehouse/health 200" --> agent["agent run.sh<br/>background"]
  agent -- "/agent/health 200" --> dq["data-quality run.sh<br/>background"]
  dq -- "/data-quality/health 200" --> tf["transform run.sh<br/>background"]
  tf -- "/transform/health 200" --> fe["frontend run.sh<br/>prints to the terminal"]
  fe -- "Ctrl+C" --> stop["stop every started process"]
```

| Order | Step | What it sets up | Docs |
|---|---|---|---|
| 1 | `git/setup.sh` | Turns on the committed git hooks (`core.hooksPath = .githooks`): the pre-commit hook runs typecheck, lint, unit tests, and the app build for changed components | [git hooks](git/README.md) |
| 2 | `databases/setup.sh` | Postgres container with `data-wizard` and `demo-warehouse` (needs Docker Desktop running) | [databases](databases/README.md) |
| 3 | `services/users/setup.sh` | Users service dependencies and `.env` (with a random `AGENT_SETTINGS_ENCRYPTION_KEY`) | [users](services/users/README.md) |
| 4 | `services/warehouse/setup.sh` | Warehouse service dependencies and `.env` | [warehouse](services/warehouse/README.md) |
| 5 | `services/agent/setup.sh` | Agent service dependencies and `.env` | [agent](services/agent/README.md) |
| 6 | `services/data-quality/setup.sh` | Data quality service dependencies and `.env` | [data quality](services/data-quality/README.md) |
| 7 | `services/transform/setup.sh` | Transform service dependencies and `.env` | [transform](services/transform/README.md) |
| 8 | `frontend/setup.sh` | `data-wizard/app` dependencies and `.env` | [frontend](frontend/README.md) |

> **Local development only.** The services have no authentication (POC). Keep every host on `127.0.0.1`.

Backend services go between the databases and the frontend, under `services/<name>/`.

## Starting

After setup, `start.sh` starts:
1. Each backend service in `SERVICES`, in order, in the background. Output goes to `.dev-logs/<service>.log` in the repo root (git-ignored). The script waits up to 30 seconds for the service's health endpoint to return `200` before starting the next one. The host and port come from the service's `.env`, then `.env.example`.
2. The frontend (`FRONTEND_RUN`), whose output goes to the terminal.

**Ctrl+C** (or closing the terminal) stops the frontend and every service the script started. Each runs in its own process group, so the whole group stops: `run.sh`, `bun`, and the server.

**Startup errors:**
- If a service's port is already in use (it's running in another terminal, or an earlier copy is stuck and no longer answers), the script stops before starting anything new and suggests `lsof -ti:<port> | xargs kill`.
- If a service can't listen because its port was taken (`EADDRINUSE` in its log), the script stops straight away; `bun --hot` would otherwise keep the failed process alive until the health timeout.
- If a service exits, or isn't healthy in time, the script prints the end of its log and stops what it already started. A users service whose database is down answers `503`, so it fails this check.

To run the parts separately instead, start each in its own terminal: `services/users/run.sh`, `services/warehouse/run.sh`, `services/agent/run.sh`, then `frontend/run.sh`.

- If a service isn't set up (no `node_modules`), the script tells you to run `./setup.sh` first.

## Stopping stale processes

If a service is left running (a closed terminal, a crashed `start.sh`, a stuck `bun --hot` copy), `start.sh` refuses to start because the port is in use. [`stop.sh`](../../stop.sh) cleans up. It only matches:
- bun or node processes **listening on a project port** (`USERS_PORT`, `WAREHOUSE_PORT`, `AGENT_PORT`, `DATA_QUALITY_PORT`, `TRANSFORM_PORT`, `APP_PORT`, read from each component's `.env`, then `.env.example`);
- bun processes whose **working directory is inside `data-wizard/`**.

Anything else on those ports is reported and left alone. Your shell, editors, VS Code's own node processes, and the Postgres container are never touched. Each process gets SIGTERM, then SIGKILL after 5 seconds. In VS Code it's the task **Stop stale Data Wizard processes** (Terminal → Run Task…, defined in `.vscode/tasks.json`).

When a component with a new port is added, add it to `PORTS` in `stop.sh` as well as to `start.sh`.

## Restarting

[`restart.sh`](../../restart.sh) runs `stop.sh`, then replaces itself with `start.sh` (`exec`), so it behaves exactly like `start.sh`: services in the background, the frontend in the foreground, and Ctrl+C stops them all. Use it after changing a service's code or `.env`. It has no lists of its own, so adding a component never requires changing it.

## Checks

`setup.sh` stops at the first failing setup step. Each root script also refuses to run if its list is out of date (the shared check is `lib/check-listed.sh`):
- `setup.sh`: any `scripts/dev/**/setup.sh` is missing from `STEPS`;
- `start.sh`: any `scripts/dev/**/run.sh` is missing from `SERVICES` or `FRONTEND_RUN`;
- either: a listed script doesn't exist.

That way a new component can't be left out.

## Adding a component
1. Add `scripts/dev/<area>/<name>/setup.sh` (plus `run.sh` if it runs a process).
2. Add the `setup.sh` to `STEPS` in the root `setup.sh`, in dependency order.
3. For a backend service, add its `run.sh` to `SERVICES` in the root `start.sh` as `"run script|service dir|HOST var|PORT var|health path"`, in start order.
4. Add a row to the table above.

## Shared helpers

[`lib/env.sh`](lib/env.sh), sourced by the setup and run scripts and by `setup.sh`:

| Function | Purpose |
|---|---|
| `ensure_env_file <dir>` | Copies `<dir>/.env.example` to `<dir>/.env` if `.env` is missing; never overwrites |
| `load_env_files <file>...` | Exports `KEY=VALUE` pairs. Earlier files win, and the shell wins over all, so pass `.env .env.example` |
