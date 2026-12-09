# Plan: Bun Orchestration at the Repository Root

- **Created:** 2026-12-08 14:56 PST · **Revised:** 2026-12-08 15:20 PST (D1–D5 decided, D2 reworked), 15:30 PST (D6 decided; see §1 Decisions)
- **Status:** IMPLEMENTED (2026-12-08). Docker-backed checks (`bun start`/`bun reset` end to end, `scripts/dev/databases/tests`) are pending: Docker is blocked in the agent sandbox. See §8.
- **Source:** the developer's request (2026-12-08): "Create a plan to add package.json and bunfig.toml workspace orchestration files to the root of the project that points at all the sub modules/services. Remove scripts that can instead be handled by bun. Any necessary scripts should live in the scripts/dev directory. Leave the docker setup untouched for now." Wanted commands (local dev): `bun install`, `bun build`, `bun run`, `bun test`, `bun lint`, `bun reset`. Follow-up: "keep separate dependency lockfiles for each app and service. I don't want a single source of truth. Update the plan to include docker fixes."
- **Checked against:** root `SPEC.md` (§7), `.claude/rules/*` (architecture, backend, workflow, testing, documentation).
- **Scope:** local development, plus the Docker-side fixes this causes (§1 "Docker fixes"). `compose.yaml`, `docker/Dockerfile.*` and `docker/web-server.ts` don't change. The images keep installing each package from its own lockfile, as today.

---

## 1. High level change description

A root `package.json` becomes the one place to run the project. Its scripts point at every package by path (`--filter './data-wizard/**'` for the app and services, `--filter './docker'` for the Docker tooling package). A root `bunfig.toml` scopes a bare root `bun test` to the root tooling tests. The root shell scripts go away. The few scripts Bun can't replace live in `scripts/dev/`.

**No Bun `workspaces` field (D2).** With workspaces, Bun keeps one root `bun.lock`, and `bun install` inside a package stops updating that package's own lockfile (verified). So the root has no dependencies and no lockfile. Every package keeps its own `bun.lock`, which stays its source of truth, and `bun install` at the root installs each package from its own lockfile.

### Command mapping (each behavior verified on Bun 1.4.5 in scratch folders)

| You asked for | You get | Why |
|---|---|---|
| `bun install` | `bun install` | Native. The root has no dependencies, so it only runs the root `postinstall`. That runs `scripts/dev/setup.sh`: `bun install --frozen-lockfile` in each package (its own `bun.lock`, as Docker does), missing `.env` files, the users encryption key (once), and git hooks. No Docker, no database. |
| `bun build` | **`bun run build`** | `bun build` is Bun's bundler and can't be overridden ("Missing entrypoints"). Runs `build` in each package that has one (today only the app). |
| `bun run` | **`bun start`** (= `bun run start`) | A bare `bun run` only prints usage. `bun start` creates or starts the dev Postgres container if needed (never resets it), then runs every app/service `dev` script at once with prefixed output (`bun run --parallel`). Ctrl+C stops them all. Replaces `start.sh` (D3). |
| `bun test` | **`bun run test`** (D1) | Runs every package's `test:unit` in its own folder (so each package's `bunfig.toml` preloads apply), then the root tooling tests. A bare root `bun test` runs only the root tooling tests (`bunfig.toml` `[test] root`), instead of crawling packages without their preloads (that failed in the scratch test). |
| `bun lint` | `bun lint` | Shorthand for `bun run lint`: `typecheck`, then `lint`, in every package. |
| `bun reset` | `bun reset` | Stops stale project processes, then recreates the dev Postgres container from scratch. Data is discarded, like today's `./setup.sh`. `.env` files and `node_modules` are kept (D4). |
| (extra) | `bun stop` | Stops stale project processes (today's `./stop.sh`). Bun has no equivalent. |

### Root files

```jsonc
// package.json (sketch). No "workspaces" and no dependencies (D2).
{
  "name": "data-wizard",
  "private": true,
  "scripts": {
    "postinstall": "bash scripts/dev/setup.sh",
    "build": "bun run --filter './data-wizard/**' build",
    "start": "bash scripts/dev/databases/setup.sh --if-missing && bun run --parallel --filter './data-wizard/**' dev",
    "lint": "bun run --filter './data-wizard/**' --filter './docker' typecheck && bun run --filter './data-wizard/**' --filter './docker' lint",
    "test": "bun run --filter './data-wizard/**' --filter './docker' test:unit && bun test",
    "reset": "bash scripts/dev/stop.sh && bash scripts/dev/databases/setup.sh",
    "stop": "bash scripts/dev/stop.sh"
  }
}
```

```toml
# bunfig.toml (sketch)
[test]
# A bare `bun test` here runs only the root tooling tests. Package tests need
# their own bunfig preloads: run them with `bun run test`.
root = "scripts/dev/tests"
```

Verified `--filter` behavior without workspaces:
- `./data-wizard/**` matches nested packages and skips `node_modules`.
- Several `--filter` flags combine.
- A package without the script is skipped.
- A failing package makes the command fail.
- Path patterns never match the root package. (`'*'` does, so it isn't used.)

### Scripts: removed, moved, kept

| Today | After | Notes |
|---|---|---|
| `setup.sh` (root) | **removed** | `bun install` (deps, env, hooks) + `bun start` (DB if missing) / `bun reset` (DB from scratch). |
| `start.sh`, `restart.sh` (root) | **removed** | `bun start` (D3). `.dev-logs/` and its `.gitignore` line go too. |
| `build.sh`, `lint.sh`, `test.sh` (root), `scripts/dev/lib/components.sh` + its tests | **removed** | Added earlier today; `bun run --filter` does the same job. |
| `stop.sh` (root) | **moved** to `scripts/dev/stop.sh` | `bun stop`; `bun reset` calls it. |
| `scripts/dev/services/*/setup.sh`, `scripts/dev/frontend/setup.sh`, `scripts/dev/git/setup.sh` | **removed** | Their jobs move into one `scripts/dev/setup.sh` (the `postinstall`). |
| `scripts/dev/services/*/run.sh`, `scripts/dev/frontend/run.sh` | **removed** | To run one component: `bun run --filter './data-wizard/services/users' dev`, or `bun run dev` in its folder. `bun --env-file` tolerates a missing `.env` (verified). |
| `scripts/dev/lib/check-listed.sh` | **removed** | No `STEPS`/`SERVICES` lists left to check. |
| `scripts/dev/lib/env.sh` | kept | Used by `setup.sh`, `stop.sh`, the database script. |
| `scripts/dev/databases/setup.sh` | kept, **+ `--if-missing`** | Plain: recreate (`bun reset`). `--if-missing`: start a stopped container, create a missing one, leave a running one alone (`bun start`). |
| `scripts/dev/services/agent/chat.ts` | kept | Manual chat tool; its README shrinks to just this. |
| `.githooks/pre-commit` | kept | Hint changes to "Run bun install first". |

```mermaid
flowchart LR
  install["bun install"] --> post["postinstall: scripts/dev/setup.sh"]
  post --> pkgs["each package: bun install --frozen-lockfile<br/>(its own bun.lock)"]
  post --> env[".env files · users key · git hooks"]
  start["bun start"] --> db["databases/setup.sh --if-missing"] --> par["bun run --parallel --filter './data-wizard/**' dev<br/>app + 5 services · Ctrl+C stops all"]
  reset["bun reset"] --> stop["scripts/dev/stop.sh"] --> recreate["databases/setup.sh<br/>(recreate, reseed)"]
  test["bun run test"] --> unit["each package: test:unit<br/>(own bunfig)"] --> root["bun test<br/>(scripts/dev/tests)"]
```

### Docker fixes

With per-package lockfiles (D2) the images need no change. They already install each package alone from its own `bun.lock` with `--frozen-lockfile`, which is what `bun install` now does locally. The root `package.json`/`bunfig.toml` aren't copied into any image. The Docker-side changes are:
1. **`docker/tests/compose.test.ts` (D6):** delete the "start order matches start.sh" test, which reads the removed `start.sh`.
2. **`docker/` joins the root commands:** `bun install` installs its tooling deps, and `bun lint` / `bun run test` check it. Today it has to be installed by hand. `docker/package.json` gains `"test:unit": "bun test"`.
3. **`docker/README.md`:** replace `./setup.sh` / `./start.sh` in "Running it next to local development" and elsewhere with the bun commands.

### Decisions

- **D1. Approved:** `bun run test`, no delegating preload.
- **D2. Approved:** a separate lockfile per package, no single source of truth. That means no Bun `workspaces` (see above); the earlier "move Docker to a root lockfile" follow-up is dropped.
- **D3. Approved:** `bun start` replaces `start.sh`. Everything starts at once. The services only warn when a dependency isn't up yet (checked in each `server.ts`), so a start-up "cannot reach" warning may show and clear. The per-service `.dev-logs/` files and the up-front "port already in use" check go away (Bun's EADDRINUSE error still shows).
- **D4. Approved:** `bun reset` = stop + recreate the database. Keeps `.env` (the users encryption key must survive) and `node_modules`.
- **D5. Approved:** rewrite `.claude/rules/backend.md` (per-service run scripts, `STEPS`/`SERVICES`) and `.claude/rules/workflow.md` ("Setup scripts"). New text: a service lives under `data-wizard/services/`, has its own `bun.lock`, `.env.example` and `bunfig.toml`, and defines `dev`, `start`, `typecheck`, `lint`, `test:unit`. The root commands pick it up by path, so there's no list to update. If the rules folder is write-protected for me, I'll hand you the text.
- **D6. Approved:** delete the "start order matches start.sh" test in `docker/tests/compose.test.ts`. Service start order isn't worth validating. `compose.yaml` keeps its `depends_on` chain as is; it just isn't tested any more. The Dockerfiles don't change.

---

## 2. Change implementation checklist

- [x] Plan approved; set `Status: APPROVED`.
- [x] Tests first (§5), failing for the right reasons.
- [x] Root `package.json` (scripts, no workspaces, no deps) and `bunfig.toml` (`[test] root`).
- [x] `"test:unit": "bun test"` in `data-wizard/app/package.json` and `docker/package.json` (`--filter` silently skips a package without the script).
- [x] `scripts/dev/setup.sh` (postinstall). Finds packages by the same rule as the root filters (`package.json` under `data-wizard/`, plus `docker/`, outside `node_modules`). For each one it runs `bun install --frozen-lockfile` and ensures `.env` where there's a `.env.example`. It also ensures `scripts/dev/databases/.env`, generates the users encryption key once (moved from `services/users/setup.sh`), and sets `core.hooksPath` (moved from `git/setup.sh`). It stops at the first failure and names the package. Idempotent, no Docker.
- [x] `scripts/dev/databases/setup.sh`: add `--if-missing`.
- [x] `git mv stop.sh scripts/dev/stop.sh`; fix its `ROOT_DIR` and "keep in step with start.sh" comment.
- [x] Remove:
  - root `setup.sh`, `start.sh`, `restart.sh`, `build.sh`, `lint.sh` and `test.sh`;
  - `scripts/dev/lib/check-listed.sh`, and `scripts/dev/lib/components.sh` with `scripts/dev/lib/tests/`;
  - `scripts/dev/services/*/{setup,run}.sh`, `scripts/dev/frontend/`, `scripts/dev/git/` (fold their README content into `scripts/dev/README.md`);
  - the `.dev-logs/` line in `.gitignore`.
- [x] Run `bun install` at the root for real. Check that no root `bun.lock` appears, every package lockfile is unchanged (`git status`), and `docker/node_modules` is installed.
- [x] Hint strings only (no logic): the "start it with …" messages in each service's `server.ts`, the integration test helpers, and the `.env.example` comments become `bun start` / `bun reset`.
- [x] `.githooks/pre-commit`: "Run bun install first".
- [x] `.vscode/tasks.json`: Local tasks become `bun install`, `bun run build`, `bun lint`, `bun run test`, `bun start`, `bun stop`, `bun reset`. Docker tasks unchanged.
- [x] Docker fixes 1–3.
- [x] Docs:
  - [x] Rewrite `scripts/dev/README.md`: command table, the diagram above, the remaining scripts, adding a service, lockfiles (each package's `bun.lock` is its own; change deps with `bun add` in that package), dependencies.
  - [x] Update the local-dev sections of the service READMEs, `data-wizard/app/README.md`, `scripts/dev/databases/README.md` (+ its `SPEC.md` line), `DEPENDENCIES.md`, `docker/README.md`.
  - [ ] Update the root `README.md` if it needs a local-dev line. Edits to it have been denied before, so I'd hand you the text.
- [x] `.claude/rules/backend.md` and `workflow.md` (D5).
- [ ] Validate: `bun install`, `bun run build`, `bun lint` and `bun run test` pass at the root, `cd docker && bun test` passes, and `bun start` / `bun reset` work end to end (Docker may be blocked in my sandbox; if so, you run those). Then a code style check, `Status: IMPLEMENTED` with notes, and a prompt-history row.

## 3. High level test change description

The root setup is mostly configuration, so most tests are static checks that fail when the config and the repo drift apart. `scripts/dev/setup.sh` has real behavior and is run against a temp-folder fake repo, with no Docker, network or installed dependencies. New tests live in `scripts/dev/tests/`, which is what a bare root `bun test` runs (and the last step of `bun run test`).

- **`orchestration.test.ts` (static):**
  - The root `package.json` has no `workspaces` and no dependencies, and there is no root `bun.lock` (D2).
  - Every package under `data-wizard/` and `docker/` has its own `bun.lock`.
  - Every app/service defines `dev`, `typecheck`, `lint` and `test:unit`. `docker/` defines `typecheck`, `lint` and `test:unit`. The app defines `build`.
  - The root scripts' `--filter` paths match every one of those packages, and nothing else.
  - Each root script points at files that exist, and `bunfig.toml`'s test root exists.
  - Nothing outside `AI Usage/` still mentions a removed script (`setup.sh` at the root, `start.sh`, `run.sh`, …), so docs and hints can't go stale.
- **`setup.test.ts`** runs `scripts/dev/setup.sh` against a fake repo (packages with a local `file:` dependency, so `bun install` works offline). It checks that:
  - each package gets its own `node_modules` and no root lockfile is written;
  - a package whose `bun.lock` is out of date fails the run, naming the package;
  - missing `.env` files are created and existing ones are kept byte-for-byte;
  - the users key is generated once and never replaces a real one;
  - `core.hooksPath` is set inside a git repo, and the step is skipped cleanly outside one.
- **`scripts/dev/databases/tests/databases.test.ts` (needs Docker, existing suite):** `--if-missing` leaves a running container and its data alone, and starts a stopped one. A plain run still recreates.
- **`docker/tests/compose.test.ts`:** the start-order test is deleted (D6). The rest of the suite is unchanged.

## 4. Test change edge case summary

- A new service folder that lacks `test:unit`/`lint`/`typecheck`/`dev`. `--filter` would skip it silently; the static test catches it.
- Someone adds `workspaces` or a root dependency, which would bring back a root lockfile: the static test fails (D2).
- A changed `package.json` without an updated `bun.lock`: `bun install` fails on that package, like the Docker build would, instead of silently rewriting the lockfile.
- `postinstall` re-run: no `.env` changes, and the users key is never regenerated once it's real. It encrypts saved OpenRouter keys.
- `postinstall` with no git repo (a zip download) or no Docker running: it succeeds.
- `--if-missing` with the container running, stopped, or absent, and with the port taken by something else (same error as today).
- `bun run test` with one failing package: non-zero exit (verified for `--filter`).

## 5. Test change implementation checklist

- [x] `scripts/dev/tests/orchestration.test.ts` and `setup.test.ts`, written first and failing.
- [x] `--if-missing` cases in `scripts/dev/databases/tests/databases.test.ts`.
- [x] Delete the start-order test in `docker/tests/compose.test.ts` (D6), plus any helper only it used; `cd docker && bun test` passes.
- [x] Remove `scripts/dev/lib/tests/` with the helper it covers.
- [x] Docs: a "Tests" section in `scripts/dev/README.md` (what each file covers, which need Docker, how to run them), and the testing notes in `scripts/dev/databases/README.md` and `docker/README.md`.

## 6. Risks

- **Parallel start noise:** start-up "cannot reach" warnings (D3).
- **`lint` stops after typecheck failures:** `typecheck && lint` doesn't run ESLint when a typecheck fails. Within each step, every package still runs.
- **Bun-version specifics:** the `--filter` path behavior and `--parallel` were verified on Bun 1.4.5. The READMEs already require Bun 1.4 or later.

## 7. Spec review (`SPEC.md`)

- **Fits:**
  - *Tech Stack → Bun: package manager, test runner.* This plan uses Bun for both, plus its script runner, and adds no dependencies (architecture rule: native tools, minimal deps).
  - *Project Submission → "Make sure project is runnable with one script".* Local dev becomes `bun install && bun start`.
  - *Services individually deployable (backend rule).* Each service keeps its own `package.json`, `bun.lock` (D2), `bunfig.toml`, `.env`/`.env.example` and Docker build path. Nothing is hoisted or shared at the root.
- **Doesn't fit / to update:**
  - *Development TODO "Create local dev setup scripts / startup scripts" (ticked).* Still true, but the mechanism changes. Suggest rewording to "local dev via root Bun commands".
  - *"Make sure project is buildable from scratch with one script".* Docker covers this. Locally, `bun run build` only builds the app; unchanged by this plan.
  - *Tech Stack lists "Node + Express".* The services are Bun. Unrelated to this plan, but worth correcting at some point.

## 8. Implementation notes (2026-12-08)

- **Done and verified in the sandbox:**
  - `bun install` at the root: no root lockfile, every package `Checked … (no changes)` from its own `bun.lock`, and `.env` files plus the users key created.
  - `bun run build` and `bun lint` pass (7 packages, `docker/` included).
  - `bun run test` passes: 908 package unit tests and 21 root tooling tests.
  - A short `bun run --parallel --filter './data-wizard/**' dev` run started the app and all five services with prefixed output. SIGINT released every port.
- **Pending (Docker blocked here):**
  - `bun start` and `bun reset` end to end;
  - `bun test scripts/dev/databases/tests`, including the new `--if-missing` cases 3a/3b.
- **Sandbox side effects:** setting `core.hooksPath` was refused (`.git/config` is read-only in the sandbox). `scripts/dev/setup.sh` now warns instead of failing, and skips the write when the value is already `.githooks`. The developer's first `bun install` sets it.
- **Root `README.md`:** not edited. It documents the Docker path only; a local-dev line is offered to the developer.
- **Observed (D3):** on a parallel start, every service logs one "cannot reach …" warning per dependency, because they all ping at the same moment. They are harmless, and `scripts/dev/README.md` mentions them. A ping retry would quiet them, but it's a logic change outside this plan.
- **Deviation:** the "removed scripts" static test matches `setup.sh`/`stop.sh` only in root-level forms (`./setup.sh`, `../../setup.sh`, "root setup.sh"), because `scripts/dev/setup.sh`, `scripts/dev/stop.sh` and `scripts/dev/databases/setup.sh` still exist. `start.sh`, `restart.sh`, `build.sh`, `lint.sh` and `test.sh` are matched anywhere.
- **Follow-up (2026-12-08):** the developer replaced the "removed scripts" stale-reference scan in `orchestration.test.ts` with a rule in `.claude/rules/documentation.md` (search for references when removing or renaming anything). The scan was mostly an agent-regression guard and brittle against legitimate mentions.
- **Follow-up (2026-12-08):** the developer dropped `scripts/dev/tests/` entirely (developer tooling needs no test suite; `workflow.md`). The root `test` script no longer ends with `&& bun test`, and `bunfig.toml` now ignores every test path at the root (`pathIgnorePatterns = ["**"]`), so a bare root `bun test` finds nothing instead of running package tests without their preloads.
