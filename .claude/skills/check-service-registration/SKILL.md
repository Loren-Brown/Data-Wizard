---
name: check-service-registration
description: Validate that a new, renamed, or removed service (or any package under data-wizard/ or docker/) is wired into the root Bun commands (bun install, bun start, bun lint, bun run test), scripts/dev/stop.sh, and the Docker setup. Use after adding, renaming, or removing a service, or after changing the root package.json, bunfig.toml, or a package's scripts.
---

## When to Use
- A service is added under `data-wizard/services/`, or one is renamed or removed.
- A package's `package.json` scripts, `bun.lock`, `bunfig.toml`, or `.env.example` port changes.
- The root `package.json` or `bunfig.toml` changes.
- A plan that adds a package reaches its validation step.

## Background
The root commands find packages **by folder**: `bun run --filter './data-wizard/**'` (plus `--filter './docker'` for lint and test), and `scripts/dev/setup.sh` installs every `package.json` under `data-wizard/` and `docker/`. There is no list of services in the root `package.json`, so a correctly placed service is picked up on its own. What can go wrong is quiet:
- `--filter` **silently skips** a package without the script, so a service missing `test:unit` never runs its tests in `bun run test`, and `bun run test` still passes.
- The root must stay free of `workspaces`, dependencies, and a lockfile (each package owns its `bun.lock`; see `.claude/rules/backend.md`).
- Three places still name services one by one: `PORTS` in `scripts/dev/stop.sh`, `docker/Dockerfile.services` (a `COPY` line and the install loop), and `compose.yaml` (a container).

## Steps
1. Run the check from the repository root:
   ```sh
   bun .claude/skills/check-service-registration/check.ts
   ```
   It reads files only. For every package it checks:
   - its own `bun.lock`;
   - the scripts the root commands run (services: `dev`, `start`, `typecheck`, `lint`, `test:unit`; the app: those minus `start`, plus `build`; `docker/`: `typecheck`, `lint`, `test:unit`);
   - a `bunfig.toml` and a `.env.example`, with a `<NAME>_PORT` that no other package uses;
   - a `dev` script that writes to the console and to `logs/dev.log` (`… 2>&1 | tee -a logs/dev.log`), and a committed `logs/.gitkeep`. The root `.gitignore` ignores the log files of `data-wizard/app` and `data-wizard/services/*` only, so a package anywhere else also needs a `.gitignore` line;
   - an entry in `stop.sh` `PORTS`;
   - for services, the Dockerfile `COPY` line, the install loop, and a `compose.yaml` container.

   It also checks the root `package.json` (no workspaces or dependencies, and the `--filter` paths in `build`, `start`, `lint`, `test`) and that there's no root `bun.lock`.
2. Fix every problem it prints, then re-run it until it reports none. Copy `bunfig.toml` and the script set from an existing service rather than writing new ones. Don't "fix" a finding by adding `workspaces` or a root dependency.
3. Confirm the new package actually runs, from the repository root. Its package name must appear in the output of each command:
   ```sh
   bun install      # "==> data-wizard/services/<name>: bun install --frozen-lockfile"
   bun lint         # "<package name> typecheck: Exited with code 0" and "... lint: ..."
   bun run test     # "<package name> test:unit: ... pass"
   ```
4. Check by hand what the script can't:
   - **Web routing (Docker):** the `web` container's `WEB_ROUTES` in `compose.yaml` has the service's path prefix (`cd docker && bun test` checks this).
   - **App config:** if the app calls the service, its `PUBLIC_<NAME>_SERVICE_URL` is in `data-wizard/app/.env.example` and `data-wizard/app/src/config.ts`.
   - **Docs:** the service README has a "Run" section using `bun start` / `bun run --filter './data-wizard/services/<name>' dev`, and `DEPENDENCIES.md` covers its packages.
5. For a removed or renamed service, also follow "Removing or renaming things" in `.claude/rules/documentation.md`.
6. Summarize: the check result, the commands run with the package visible in each, and anything fixed or left for the user (e.g. Docker runs, which may be blocked in the sandbox).
