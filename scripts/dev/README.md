# Dev Scripts

Local development scripts, one folder per component. The root [`SETUP.sh`](../../SETUP.sh) runs every component's `setup.sh` in dependency order:

```sh
./SETUP.sh          # set up everything (re-running resets local state)
./SETUP.sh --list   # show the steps without running them
```

| Order | Step | What it sets up | Docs |
|---|---|---|---|
| 1 | `databases/setup.sh` | Postgres container with `data-wizard` and `demo-warehouse` (needs Docker Desktop running) | [databases](databases/README.md) |
| 2 | `frontend/setup.sh` | `data-wizard/app` dependencies and `.env` | [frontend](frontend/README.md) |

Backend services will go between the databases and the frontend, under `services/<name>/`.

`SETUP.sh` stops at the first failing step. It also refuses to run if any `scripts/dev/**/setup.sh` is missing from its `STEPS` list, so a new component can't be left out.

## Adding a component
1. Add `scripts/dev/<area>/<name>/setup.sh` (plus `run.sh` if it runs a process).
2. Add it to `STEPS` in `SETUP.sh`, in dependency order.
3. Add a row to the table above.

## Shared helpers

[`lib/env.sh`](lib/env.sh), sourced by the setup scripts:

| Function | Purpose |
|---|---|
| `ensure_env_file <dir>` | Copies `<dir>/.env.example` to `<dir>/.env` if `.env` is missing; never overwrites |
| `load_env_files <file>...` | Exports `KEY=VALUE` pairs. Earlier files win, and the shell wins over all, so pass `.env .env.example` |
