# Plan: Run the Whole Project with Docker Compose

- **Created:** 2026-11-30 17:33 PST · **Revised:** 2026-11-30 (decisions; see §6)
- **Status:** IMPLEMENTED (2026-11-30). The first `docker compose up --build` is pending (Docker is blocked in the agent sandbox); see §7.
- **Source:** the developer's request (2026-11-30): "Set up a docker compose in the root directory that spins up the entire project in containers. Somebody with the repo should run one command to set up and run the entire project." This follows the earlier advice: one shared image run as several containers, plus Postgres, plus the web app.
- **Checked against:** root `SPEC.md` (the TODO "Package project so it's easy to run") and `.claude/rules/backend.md` (each service deployable on its own, with configurable ports and hosts).
- **Scope:** new files only (a compose file, Dockerfiles, a proxy config, docs, and a config test). **No service or app code changes.** Every difference from local development is an environment value, because the services, the app, and the database scripts already read their hosts, ports, URLs, and addresses from the environment. The existing `setup.sh` and `start.sh` local workflow is unchanged.

> **Still not secure.** The containers run the same POC: no authentication, the Postgres trust login, and a fixed development encryption key unless one is supplied. The app is published on `127.0.0.1` only.

---

## 1. High level change description

### The one command

```sh
docker compose up --build
```

It builds the images, creates and seeds both databases on the first run, starts every service in dependency order, and serves the app at **http://localhost:8080**. Then:
- `docker compose down` stops everything and keeps the data;
- `docker compose down -v` also deletes the data, so the next `up` starts fresh, like `./setup.sh`.

The only prerequisite is Docker (Docker Desktop on macOS or Windows). No Bun, no `setup.sh`.

### What runs

```mermaid
flowchart LR
  browser["Browser<br/>http://localhost:8080"] --> web
  subgraph compose["docker compose (network: data-wizard)"]
    web["web: Bun<br/>built app + reverse proxy"]
    web -- "/users/*" --> users["users :4001"]
    web -- "/warehouse/*" --> warehouse["warehouse :4002"]
    web -- "/agent/*" --> agent["agent :4003"]
    web -- "/data-quality/*" --> dq["data-quality :4004"]
    web -- "/transform/*" --> transform["transform :4005"]
    users & warehouse & agent & dq & transform --> pg[("postgres<br/>data-wizard + demo-warehouse<br/>volume: pgdata")]
  end
  agent -.-> openrouter["OpenRouter (internet)"]
```

| Service | Image | Starts after (healthy) | Notes |
|---|---|---|---|
| `postgres` | `postgres:18.7-alpine` (same as dev) | — | Mounts `scripts/dev/databases/sql` as the init scripts and `Assignment Notes/Example Datasets` as `/datasets`, read-only. Data in the named volume `pgdata`. **Published on `127.0.0.1:${DATA_WIZARD_DB_PORT:-5433}`** (decision 4). That's 5433, not 5432, so it doesn't clash with the dev Postgres container. |
| `users` | `data-wizard-services` | postgres | |
| `warehouse` | same | users | Its health needs only the users service, as today. |
| `agent` | same | users, warehouse | |
| `data-quality` | same | agent | |
| `transform` | same | data-quality | |
| `web` | `data-wizard-web` | transform | A small **Bun server** (decision 1), `docker/web-server.ts`, that serves the built app (any other path falls back to `index.html`, for client routing) and proxies each service's path prefix with `fetch`, including WebSocket upgrades for `/agent/session/*/socket`. Published on `127.0.0.1:${DATA_WIZARD_PORT:-8080}`. |

### Images
- **`docker/Dockerfile.services`:** one image for all five services, from the pinned Bun image (`oven/bun:1.4.5-alpine`, the same Bun version as development).
  - For each service it copies `package.json` and `bun.lock` first and runs `bun install --frozen-lockfile --production`, so Docker caches the installs; then it copies `src/` and the OpenAPI files.
  - A compose service picks its folder with `working_dir` and runs `bun run start`, the existing script, which loads `.env.example`.
  - Compose sets only the values that differ: environment variables win over `--env-file` (checked), and a missing `.env` is ignored (checked).
- **`docker/Dockerfile.web`:** two stages, both on the pinned Bun image, so no nginx.
  1. Build: runs the app's existing `bun run build` with the `PUBLIC_*` values for containers.
  2. Run: copies `dist/` and `docker/web-server.ts`. The server has no dependencies (`Bun.serve`, `Bun.file`, `fetch`, Bun WebSockets) and reads its routes (prefix → upstream) from environment variables.
- **`.dockerignore`:** leaves out `node_modules`, every `.env` (secrets never enter an image), `dist`, `.git`, `.dev-logs`, and `AI Ussage`.

### The environment values that differ from local development
1. **Bind on all interfaces:** `USERS_HOST`, `WAREHOUSE_HOST`, `AGENT_HOST`, `DATA_QUALITY_HOST`, and `TRANSFORM_HOST` are `0.0.0.0`. The agent's own MCP calls already switch to `127.0.0.1` for a wildcard bind.
2. **Service URLs by name:** `USERS_SERVICE_URL=http://users:4001`, `WAREHOUSE_SERVICE_URL=http://warehouse:4002`, `AGENT_SERVICE_URL=http://agent:4003`, `DATA_QUALITY_SERVICE_URL=http://data-quality:4004`, `TRANSFORM_SERVICE_URL=http://transform:4005`.
3. **Database:** `DB_HOST=postgres` for users, data quality, and transform.
4. **The seeded demo connection:** `DEMO_WAREHOUSE_ADDRESS=postgresql://admin@postgres:5432/demo-warehouse` on the postgres container. The seed script already reads it, so the warehouse and agent services reach the demo warehouse by name.
5. **Browser URLs:** the app is built with every `PUBLIC_*_SERVICE_URL=/` (same origin through the web server: no CORS, and no service ports exposed). `CORS_ORIGIN=http://localhost:${DATA_WIZARD_PORT:-8080}` is set anyway, for direct calls.
6. **Encryption key:** `AGENT_SETTINGS_ENCRYPTION_KEY=${AGENT_SETTINGS_ENCRYPTION_KEY:-<the .env.example development key>}`. One command works with no setup; anyone can supply their own key in a root `.env` or the shell. Changing it later makes saved keys unreadable, as documented today.

### Health and order
- Every service has a compose `healthcheck` on its existing health endpoint, using `wget` from Alpine's busybox. Postgres uses `pg_isready`, which only succeeds once the init scripts have finished.
- `depends_on` with `condition: service_healthy` gives the same start order as `start.sh`.
- `restart: unless-stopped` on each service.
- The first start loads the datasets (about 43 MB of CSV), which takes about a minute. Later starts are fast.

---

## 2. Change implementation checklist

- [x] `compose.yaml` (root): the 7 services, the `pgdata` volume, the `data-wizard` network, healthchecks, `depends_on`, and environment values.
- [x] `docker/Dockerfile.services`, `docker/Dockerfile.web`, `.dockerignore`.
- [x] `docker/web-server.ts`: static files with an `index.html` fallback; a prefix → upstream proxy (method, headers, body, status, streaming, `X-Forwarded-*`); WebSocket upgrade and relay; a `/healthz` for its own healthcheck. Formal headers and strict typing; unit tests (below).
- [x] Pin the Bun image tag (checked against Docker Hub during implementation).
- [x] `docker/smoke.sh`: after `up`, checks each service's health **through the proxy** and the app's `index.html`, and prints pass or fail. It is run by hand, since Docker isn't available to the agent's sandbox.
- [x] Docs:
  - `docker/README.md` (what runs, the one command, stopping and resetting, the port and key overrides, logs, troubleshooting, the not-secure notice, a diagram);
  - `scripts/dev/README.md` (a "Run with Docker" pointer);
  - `DEPENDENCIES.md` (the `oven/bun` and `postgres` images);
  - `FEATURES.md` (not needed; no user-facing change).
  - The root `README.md` is the developer's file: a Quick start snippet is offered for them to paste.
- [x] Plan: set `Status: IMPLEMENTED` and add notes. Add a prompt-history row.

## 3. High level test change description

Docker can't run in the agent's sandbox, so:
- **Web server unit tests** (`docker/tests/web-server.test.ts`), with real local upstreams on random ports:
  - static files, and the `index.html` fallback for client routes;
  - each prefix proxied with its method, body, query, headers, and status passed through, and the upstream's error kept;
  - an unknown upstream giving `502`;
  - a WebSocket relayed both ways and closed on either side;
  - `/healthz`.
- **A config test** (`docker/tests/compose.test.ts`, run with `bun test docker/tests`) parses `compose.yaml` and checks, without Docker:
  - every Bun package under `data-wizard/services/` has a compose service, and every compose service has a healthcheck;
  - every service binds `0.0.0.0`, and its upstream URLs and `DB_HOST` use compose service names, never `127.0.0.1` or `localhost`;
  - `depends_on` matches the `start.sh` order;
  - the web server's routes cover each service's path prefix at the right `name:port`;
  - the web build sets every `PUBLIC_*_SERVICE_URL` the app's `config.ts` requires;
  - `.dockerignore` leaves out `.env` files and `node_modules`;
  - every image tag is an exact version.
- **The smoke script**, run by the developer: `docker compose up --build -d && docker/smoke.sh`, then the manual checks in §5.

## 4. Test change edge case summary
- **A new service:** a package added under `data-wizard/services/` without a compose entry fails the config test, like `start.sh`'s list check.
- **`localhost` or `127.0.0.1`** left in a container-to-container URL fails the test.
- **The port is taken:** `DATA_WIZARD_PORT=9090 docker compose up --build` publishes elsewhere, and the browser URLs stay valid because they are same-origin.
- **A second `up`** with an existing volume skips the init scripts (Postgres only runs them on an empty volume), and the data is kept. `down -v` resets.
- **The dev setup at the same time:** no host port clashes. The services aren't published; Postgres is on 5433 (dev uses 5432) and the web on 8080 (dev uses 3000). `DATA_WIZARD_DB_PORT` changes the Postgres port.
- **No OpenRouter key yet:** the app works, and Evaluate and Fix show the existing "save an Open Router key" message.
- **An init script fails** (for example, a missing dataset): Postgres never becomes healthy, nothing else starts, and `docker compose logs postgres` shows the error. The README says so.

## 5. Test change implementation checklist
- [x] `docker/tests/compose.test.ts`, written first; it fails until the files exist.
- [x] `docker/smoke.sh`.
- [ ] Manual, by the developer:
  1. `docker compose up --build`;
  2. `docker/smoke.sh`;
  3. open http://localhost:8080 and sign in;
  4. save an Open Router key, Evaluate a table, Fix it, Approve, and Export;
  5. `docker compose down` then `up`: the data is still there;
  6. `down -v` then `up`: a fresh start.
- [x] Docs: the tests section of `docker/README.md`.

---

## 6. Decisions (2026-11-30)

| # | Question | Answer | Effect on the plan |
|---|---|---|---|
| 1 | Web server | **Bun** | `docker/web-server.ts` (static files, proxy, WebSockets) on the Bun image; no nginx |
| 2 | Web port | **8080** | `${DATA_WIZARD_PORT:-8080}` |
| 3 | Encryption key | **The development default, with an override** | `${AGENT_SETTINGS_ENCRYPTION_KEY:-…}` |
| 4 | Postgres | **Expose it** | `127.0.0.1:${DATA_WIZARD_DB_PORT:-5433}:5432`. 5433, so it doesn't clash with the dev container on 5432. |

## 7. Implementation notes

**What was built**

| File | Purpose |
|---|---|
| `compose.yaml` | The stack |
| `.dockerignore` | Keeps files out of the build context |
| `docker/Dockerfile.services` | One image for the five services |
| `docker/Dockerfile.web` | Builds the app, then serves it |
| `docker/web-server.ts` | Static files, proxy, WebSocket relay |
| `docker/smoke.sh` | Checks the running stack |
| `docker/README.md` | How to run, stop, reset, and troubleshoot |
| `docker/tests/` | Web server and compose tests |

`docker/` is a small Bun package (dev tools only) so the web server gets the same strict typecheck, lint, and tests as the services.

**Verified without Docker** (the sandbox can't run it)
- **Image tags:** `oven/bun:1.4.5-alpine` and `postgres:18.7-alpine` exist on Docker Hub.
- **Service installs:** `bun install --frozen-lockfile --production` works for all five services from their committed lockfiles.
- **Environment precedence:** environment variables override Bun's `--env-file`, and a missing `.env` is ignored, so `bun run start` plus compose's values is enough.
- **The app build in the container's layout:**
  - the app is under `/app/data-wizard/app`, with the README at `/app/README.md`;
  - every `PUBLIC_*_SERVICE_URL=/`;
  - the build succeeded, bundled the README, and baked in no `localhost` service URLs.
- **The web server against real services:** with the built app and the developer's running local services:
  - `/healthz`, `/`, and `/explorer` were served;
  - every service's health and a real user lookup came through the proxy.
- **Tests:** `docker` passes 23 tests (13 web server, 10 compose and config), with typecheck and lint clean.

**Additions and deviations**
- **Deep routes:** the built page loads its bundle as `./index-<hash>.js`. The web server serves a file missing at a deeper path from the root by name, so a future nested page route still loads (tested).
- **Postgres volume:** mounted at `/var/lib/postgresql`, as the Postgres 18 image expects. Its healthcheck uses `pg_isready` over TCP, which only succeeds after the init scripts finish.
- **Run as non-root:** both images run as the image's `bun` user.
- **The datasets and `AI Ussage`** are left out of the build context (Postgres mounts the datasets at run time), which keeps image builds fast.
- **The pre-commit hook** checks only the Bun packages under `data-wizard/`. `docker/` is checked with `cd docker && bun run check`, as documented.
- **The root `README.md`** is the developer's file, so the Quick start snippet is given in the conversation, not written.

**Still to do (manual)**
1. `docker compose up --build`. The first run builds the images and loads the datasets.
2. `docker/smoke.sh` in another terminal.
3. Open http://localhost:8080, sign in, save an Open Router key, then Evaluate, Fix, Approve, and Export.
4. `docker compose down` then `up`: the data is kept. `down -v` then `up`: a fresh start.
