# Frontend Dev Scripts

Scripts for running the Data Wizard app (`data-wizard/app`) locally.

| Script | What it does |
|---|---|
| `setup.sh` | Checks for Bun, creates `.env` from `.env.example` if missing, and runs `bun install --frozen-lockfile`. Safe to re-run. |
| `run.sh` | Creates `.env` from `.env.example` if missing, then starts the dev server with hot reload (`bun run dev`). Host and port come from `APP_HOST` and `APP_PORT` in `.env` (default `localhost:3000`). |
| `env.sh` | Shared helper sourced by both scripts. `ensure_env_file <dir>` copies `.env.example` to `.env` only when `.env` is missing, so it never overwrites your local settings. |

`.env.example` is the only env file in git. Your `.env` is ignored, so put local overrides there.

```sh
./scripts/dev/frontend/setup.sh
./scripts/dev/frontend/run.sh
```

## Dependencies
- [Bun](https://bun.sh) 1.4 or later
