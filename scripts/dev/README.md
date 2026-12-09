# Local Development

Data Wizard runs locally through **root `package.json` commands**. Each package (the app, every service, and the `docker/` tooling) keeps its own `package.json`, `bun.lock`, `bunfig.toml`, and `.env`. The root has no dependencies and no lockfile: its scripts point at the packages by folder with `bun run --filter`. The scripts Bun can't replace live in this folder.

**Prefer containers?** `docker compose up --build` from the repository root runs everything with only Docker installed (the app on http://localhost:8080). See [docker/README.md](../../docker/README.md). It doesn't use these commands, and the two setups don't share ports or data.

> **Local development only.** The services have no authentication (POC). Keep every host on `127.0.0.1`.

## Commands

Run them from the repository root.

| Command | What it does |
|---|---|
| `bun install` | Installs every package from its **own** `bun.lock` (`--frozen-lockfile`, as the Docker images do), creates missing `.env` files, generates the users service's encryption key once, and turns on the git hooks. Needs no Docker. Safe to re-run. |
| `bun start` | Creates the dev Postgres container if it's missing (or starts it if it's stopped; data is kept), then runs every package's `dev` script at once, with hot reload and output prefixed by package. Each package's output is also appended to its own `logs/dev.log` (see [Logs](#logs)). **Ctrl+C** stops them all. The app is on http://localhost:3000. |
| `bun run build` | Builds every package that has a `build` script (today only the app, into `data-wizard/app/dist/`; the services run from source). |
| `bun lint` | `typecheck` (tsc), then `lint` (ESLint), in every package. |
| `bun run test` | Every package's unit tests (`test:unit`, in its own folder with its own `bunfig.toml`). No database needed. |
| `bun reset` | Stops stale project processes, then **recreates the dev database from scratch** (both databases reloaded; data changes are lost). Keeps `.env` files and `node_modules`. |
| `bun stop` | Stops stale project processes (see [Stopping stale processes](#stopping-stale-processes)). |

Two commands can't be the bare Bun names, because Bun keeps those for itself: `bun build` is Bun's bundler (use `bun run build`), and a bare `bun run` only prints usage (use `bun start`). A bare `bun test` at the root finds no tests (`bunfig.toml` ignores every path there), because the package tests only work with their own `bunfig.toml`; use `bun run test`.

```mermaid
flowchart LR
  install["bun install"] --> post["postinstall: scripts/dev/setup.sh"]
  post --> pkgs["each package: bun install --frozen-lockfile<br/>(its own bun.lock)"]
  post --> env[".env files · users key · git hooks"]
  start["bun start"] --> db["databases/setup.sh --if-missing"] --> par["bun run --parallel --filter './data-wizard/**' dev<br/>app + services · Ctrl+C stops all"]
  reset["bun reset"] --> stop["stop.sh"] --> recreate["databases/setup.sh<br/>(recreate, reseed)"]
  test["bun run test"] --> unit["each package: test:unit<br/>(its own bunfig.toml)"]
```

### One package at a time

- Run a script in one package from the root: `bun run --filter './data-wizard/services/users' dev`. Or `cd` into the package and run `bun run dev`, `bun test`, `bun run check`, and so on.
- Integration tests need the dev database (`bun start` creates it) and are not part of `bun run test`. Run `bun run test:integration` in a service folder.
- The services only warn when another service isn't up yet, so with `bun start` you may see a "cannot reach" warning right after start. It clears once that service is listening.

### Logs

Each package's `dev` script sends the server's output (stdout and stderr) to the console **and** appends it to `logs/dev.log` in the package folder: `data-wizard/app/logs/dev.log`, `data-wizard/services/<name>/logs/dev.log`. This works for `bun start` and for one package's `bun run dev`.

- Each run starts with a `== dev started YYYY-MM-DD HH:MM:SS ==` line. The file is appended to, never cleared, so the previous run is still there after a restart (useful when a service had to be restarted to recover). Delete the file to start fresh.
- The script runs the server through `tee` with `set -o pipefail`, so a server that crashes still fails the script.
- The log files are ignored by git (root `.gitignore`) and kept out of Docker images (`.dockerignore`). The `logs/` folders are kept in git by an empty `.gitkeep`. Docker containers run `start`, not `dev`, so they log to `docker compose logs` only.

### Lockfiles

Every package's `bun.lock` is its own source of truth; there is no shared lockfile. To change a dependency, run `bun add` / `bun remove` **in that package's folder**, which updates its `bun.lock`. `bun install` at the root never rewrites a lockfile: if a `package.json` no longer matches its `bun.lock`, it stops and names the package. The Docker build would fail the same way.

### VS Code tasks

`.vscode/tasks.json` (Terminal → Run Task…) has a **Local:** task for each command: Install, Build, Lint, Test (the default test task), Start (in its own terminal; Terminate Task stops everything), Stop, and Reset. The default build task (⇧⌘B / Ctrl+Shift+B), **Local: Stop, Build, Start**, runs Stop, Build, and Start in that order, each waiting for the one before, then opens the app (http://localhost:3000) in a VS Code tab (**Local: Open App**, VS Code's built-in Simple Browser) as soon as it's up. Local: Start counts as ready when the app prints "Data Wizard app running at"; the services may still be starting for a few more seconds. The **Docker:** tasks are described in [docker/README.md](../../docker/README.md#vs-code-tasks).

## Scripts in this folder

| Script | Run by | What it does |
|---|---|---|
| [`setup.sh`](setup.sh) | `bun install` (root `postinstall`) | Git hooks, `.env` files, the users key, and `bun install --frozen-lockfile` in every package. A package is any folder under `data-wizard/` or `docker/` with a `package.json`, outside `node_modules`. |
| [`stop.sh`](stop.sh) | `bun stop`, `bun reset` | Stops stale project processes. `--list` only shows them. |
| [`databases/setup.sh`](databases/setup.sh) | `bun start` (`--if-missing`), `bun reset` | The Postgres container with `data-wizard` and `demo-warehouse`; needs Docker Desktop running. See [databases](databases/README.md). |
| [`services/agent/chat.ts`](services/agent/chat.ts) | you | A terminal chat with the agent service. See [chat tool](services/agent/README.md). |
| [`lib/env.sh`](lib/env.sh) | the scripts above | Shared `.env` helpers (below). |

### `.env` files

`.env.example` is the only env file in git; your `.env` is ignored, so put local overrides there. `setup.sh` copies `.env.example` to `.env` only when `.env` is missing, and never overwrites it. Each package's scripts load `.env.example`, then `.env` on top. The users service's `.env` gets a random `AGENT_SETTINGS_ENCRYPTION_KEY` the first time; it is never replaced, since that would make saved OpenRouter keys unreadable.

## Stopping stale processes

If a service is left running (a closed terminal, a crashed `bun start`, a stuck `bun --hot` copy), its port stays taken and the next `bun start` fails with `EADDRINUSE`. `bun stop` ([`stop.sh`](stop.sh)) cleans up. It only matches:
- bun or node processes **listening on a project port** (`USERS_PORT`, `WAREHOUSE_PORT`, `AGENT_PORT`, `DATA_QUALITY_PORT`, `TRANSFORM_PORT`, `APP_PORT`, read from each package's `.env`, then `.env.example`);
- bun processes whose **working directory is inside `data-wizard/`**.

Anything else on those ports is reported and left alone. Your shell, editors, VS Code's own node processes, and the Postgres container are never touched. Each process gets SIGTERM, then SIGKILL after 5 seconds. When a service with a new port is added, add it to `PORTS` in `stop.sh`.

## Git hooks

`bun install` points git at the committed hooks in `.githooks/` (`git config core.hooksPath .githooks`, this clone only). It does nothing outside a git repository, and only warns if the config can't be written.

```mermaid
flowchart LR
  commit["git commit"] --> hook[".githooks/pre-commit"]
  hook --> find["components with staged changes<br/>(Bun packages under data-wizard/)"]
  find --> check["bun run check<br/>typecheck · lint · unit tests"]
  check --> build["bun run build<br/>(packages with a build script)"]
  build --> ok{"all pass?"}
  ok -- yes --> done["commit made"]
  ok -- no --> blocked["commit blocked; failing output shown"]
```

- **What it checks:** each **component** with staged changes: any Bun package under `data-wizard/`, so a new service is picked up without editing the hook.
- **Per component:** `bun run check` (typecheck, lint, unit tests), then `bun run build` when the package has a `build` script (today only the app). Integration tests are not run.
- **Working tree:** the checks run on the working tree, so unstaged edits in a changed component are included; the hook warns when there are some.
- **Missing dependencies:** a component without `node_modules` fails with "Run bun install (repository root) first."

| Command | Effect |
|---|---|
| `git commit` | Checks the components with staged changes |
| `DW_HOOK_ALL=1 git commit` | Checks every component |
| `git commit --no-verify` | Skips the hook once |
| `./.githooks/pre-commit` | Runs the checks by hand, without committing |
| `git config --unset core.hooksPath` | Turns the hooks off for this clone |

## Adding a service

1. Create `data-wizard/services/<name>/` with its own `package.json` and `bun.lock` (`bun install` in that folder), `bunfig.toml`, and `.env.example`.
2. Give it the scripts every package needs: `dev`, `start`, `typecheck`, `lint`, and `test:unit` (plus `test:integration` if it has integration tests). `--filter` skips a package without the script **silently**, so a missing `test:unit` means its tests never run in `bun run test`. Copy `dev` from another service so it writes to `logs/dev.log`, and add an empty `logs/.gitkeep`.
3. Add its port to `PORTS` in [`stop.sh`](stop.sh).
4. For Docker, add it to `docker/Dockerfile.services` (a `COPY` line and the install loop) and `compose.yaml` (a container and a `WEB_ROUTES` entry).
5. Validate with the `check-service-registration` skill: `bun .claude/skills/check-service-registration/check.ts` reports a missing script, lockfile, `bunfig.toml`, port, `PORTS` entry, Docker entry, or dev log setup.

The root commands have no list to register it in: `bun install`, `bun start`, `bun lint`, and `bun run test` find it by folder.

## Shared helpers

[`lib/env.sh`](lib/env.sh), sourced by `setup.sh`, `stop.sh`, and `databases/setup.sh`:

| Function | Purpose |
|---|---|
| `ensure_env_file <dir>` | Copies `<dir>/.env.example` to `<dir>/.env` if `.env` is missing; never overwrites |
| `load_env_files <file>...` | Exports `KEY=VALUE` pairs. Earlier files win, and the shell wins over all, so pass `.env .env.example` |

## Tests

The dev scripts themselves have no test suite (developer tooling; see `.claude/rules/workflow.md`). The one suite in this folder is for the databases:

| Tests | Covers | Needs |
|---|---|---|
| [`databases/tests/`](databases/tests) | The databases, plus `databases/setup.sh` reset and `--if-missing` | Docker; see [databases](databases/README.md) |

```sh
bun test scripts/dev/databases/tests  # after `bun start`; about a minute
```

## Dependencies

- [Bun](https://bun.sh) 1.4 or later (for `bun run --filter` and `--parallel`).
- Bash (macOS's built-in 3.2 is enough), Git, and `lsof` (for `stop.sh`).
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) for the dev database (`bun start`, `bun reset`). `bun install` doesn't need it.
