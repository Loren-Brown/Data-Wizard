# Docker

Runs the whole of Data Wizard in containers with **one command**, from the repository root:

```sh
docker compose up --build
```

Then open **http://localhost:8080** and sign in as `loren.brown@data-wizard.demo` (any password). To use Evaluate and Fix, open user settings → **Open Router Key**, choose a model, and paste your OpenRouter API key.

The only prerequisite is Docker: Docker Desktop on macOS or Windows, or Docker Engine with the Compose plugin on Linux. No Bun, and none of the local `bun install` / `bun start` steps. The first run builds the images and loads the demo datasets, which takes a few minutes. Later starts take seconds.

> **Not a secure setup.** Data Wizard is a proof of concept:
> - nothing has authentication;
> - Postgres trusts every login;
> - saved API keys are encrypted with a fixed development key unless you set your own (below).
>
> The app and Postgres are published on `127.0.0.1` only. Don't run this on a shared or public machine.

```mermaid
flowchart LR
  browser["Browser<br/>http://localhost:8080"] --> web
  subgraph compose["docker compose (project: data-wizard)"]
    web["web<br/>built app + same-origin proxy<br/>(docker/web-server.ts)"]
    web -- "/users/*" --> users["users :4001"]
    web -- "/warehouse/*" --> warehouse["warehouse :4002"]
    web -- "/agent/*" --> agent["agent :4003"]
    web -- "/data-quality/*" --> dq["data-quality :4004"]
    web -- "/transform/*" --> transform["transform :4005"]
    users & warehouse & agent & dq & transform --> pg[("postgres<br/>data-wizard + demo-warehouse<br/>volume: pgdata")]
  end
  agent -.-> openrouter["OpenRouter (internet)"]
  pg -.- dev["127.0.0.1:5433<br/>(psql, DB tools)"]
```

## Commands

| Command | What it does |
|---|---|
| `docker compose up --build` | Builds the images, then starts everything in the foreground. Ctrl+C stops it. |
| `docker compose up --build -d` | The same, in the background |
| `docker/smoke.sh` | Checks the app and every service's health through the web server |
| `docker compose ps` | Each container's state and health |
| `docker compose logs -f transform` | One service's logs (`users`, `warehouse`, `agent`, `data-quality`, `transform`, `web`, `postgres`) |
| `docker compose down` | Stops and removes the containers. **The data is kept.** |
| `docker compose down -v` | The same, and deletes the database volume: the next `up` recreates and reloads both databases, like `bun reset` locally |
| `docker compose exec postgres psql -U admin -d data-wizard` | A SQL shell |

### VS Code tasks

`.vscode/tasks.json` wraps the main commands (Terminal → Run Task…):

| Task | Runs | Notes |
|---|---|---|
| **Docker: Build** | `docker compose build` | In the build group; the default (⇧⌘B / Ctrl+Shift+B) is **Local: Stop, Build, Start** |
| **Docker: Start** | `docker compose up -d --wait` | Starts in the background (building images if missing) and returns once every container is healthy |
| **Docker: Stop** | `docker compose down` | The data is kept |
| **Docker: Reset** | `docker compose down -v` | **Deletes the database volume.** The next Start reloads both databases |

The **Local:** tasks next to them run the local development commands; see [scripts/dev/README.md](../scripts/dev/README.md#vs-code-tasks).

## What runs

| Container | Image | Starts after (healthy) | Published |
|---|---|---|---|
| `postgres` | `postgres:18.7-alpine` | — | `127.0.0.1:5433` |
| `users` | `data-wizard-services:local` | postgres | — |
| `warehouse` | same | users | — |
| `agent` | same | warehouse | — |
| `data-quality` | same | agent | — |
| `transform` | same | data-quality | — |
| `web` | `data-wizard-web:local` | transform | `127.0.0.1:8080` |

- **Start order:** every container has a healthcheck on its health endpoint, and each starts only when the one before it is healthy (users → warehouse → agent → data-quality → transform → web). All restart on failure.
- **`postgres`:**
  - uses the same image and init scripts as development (`scripts/dev/databases/sql`, mounted read-only), with the datasets mounted from `datasets/`;
  - the scripts run only on the first start, with an empty volume;
  - data lives in the named volume `pgdata`;
  - the seeded "Demo Warehouse" connection points at `postgres:5432` (`DEMO_WAREHOUSE_ADDRESS`), so the services reach it by name;
  - it's published on **5433**, not 5432, so it doesn't clash with the development database container. Connect with `postgresql://admin@127.0.0.1:5433/data-wizard`.
- **`Dockerfile.services`:** one image for all five backend services, on the pinned Bun image (`oven/bun:1.4.5-alpine`).
  - It installs each service's production dependencies from its lockfile, then copies the code.
  - Compose runs it once per service, in the service's folder, with the service's own `bun run start`.
  - That script loads the committed `.env.example`, and compose's environment values override it (environment variables win over `--env-file`).
- **`Dockerfile.web`:**
  - builds the app with every `PUBLIC_*_SERVICE_URL=/`, so the browser calls the same origin (no CORS, no service ports exposed);
  - sets `PUBLIC_REPOSITORY_URL` (build arg, default `https://github.com/Loren-Brown/Data-Wizard/blob/main`), where the landing page's README links open;
  - copies the build and `web-server.ts` into a second, small Bun image;
  - the landing page bundles the root `README.md`.
- **`web-server.ts`:** a dependency-free Bun server.
  - **Static files:** it serves the built app, with any page route (e.g. `/explorer`) falling back to `index.html`.
  - **Proxy:** it forwards each service's path prefix (`WEB_ROUTES`) with the method, headers, and body as they are, and relays WebSockets.
  - **Errors:** an unreachable service gives `502`.
  - **Health:** `/healthz` answers `ok`.
- **`.dockerignore`** keeps `node_modules`, every `.env`, build output, git, and the datasets out of the images. The committed `.env.example` files are included.

### How containers differ from local development

Only environment values change (set in `compose.yaml`); no code does.

| Setting | Local (`bun start`) | Containers |
|---|---|---|
| `*_HOST` (bind address) | `127.0.0.1` | `0.0.0.0` |
| Service URLs (`USERS_SERVICE_URL`, …) | `http://127.0.0.1:400x` | `http://<service>:400x` |
| `DB_HOST` | `127.0.0.1` | `postgres` |
| Demo warehouse address | `postgresql://admin@127.0.0.1:5432/demo-warehouse` | `postgresql://admin@postgres:5432/demo-warehouse` |
| App's service URLs (`PUBLIC_*_SERVICE_URL`) | `http://localhost:400x` | `/` (same origin) |
| `CORS_ORIGIN` | `http://localhost:3000` | `http://localhost:8080` |

## Settings

Set these in your shell, or in a `.env` file at the repository root (Compose reads it, and git ignores it).

| Variable | Default | Meaning |
|---|---|---|
| `DATA_WIZARD_PORT` | `8080` | The app's port on `127.0.0.1` |
| `DATA_WIZARD_DB_PORT` | `5433` | Postgres's port on `127.0.0.1` |
| `AGENT_SETTINGS_ENCRYPTION_KEY` | The development key from `data-wizard/services/users/.env.example` | Encrypts saved API keys. Use your own with `openssl rand -base64 32`. Changing it later makes keys already saved unreadable (save them again). |

## Running it next to local development

The two setups don't share ports or data:
- **Containers:** the app on 8080, Postgres on 5433, and the services unpublished.
- **Local development** (`bun start`): the app on 3000, the services on 4001–4005, and Postgres on 5432.

Changes you make in one don't appear in the other.

## Troubleshooting
- **Something isn't healthy:** run `docker compose ps`, then `docker compose logs <service>`. A service waits for the one before it, so look at the first unhealthy one.
- **Postgres never becomes healthy on the first run:** an init script failed, e.g. a missing dataset under `datasets/`. See `docker compose logs postgres`, fix it, then `docker compose down -v` and `up` again.
- **Port in use:** run `DATA_WIZARD_PORT=9090 docker compose up --build` (or `DATA_WIZARD_DB_PORT=5434`).
- **Code changes aren't showing:** `up --build` rebuilds the images. A database schema change also needs `down -v`, because init scripts run only on an empty volume.
- **Evaluate or Fix says to save a key:** open user settings → Open Router Key.

## Tests

```sh
cd docker && bun run check                  # typecheck + lint + tests (no Docker needed)
bun lint && bun run test                   # from the repository root: these cover docker/ too
docker/smoke.sh                            # after `docker compose up --build -d`
```

| Test | Covers |
|---|---|
| `tests/web-server.test.ts` | Against a real local upstream: the routes setting, static files and the page fallback, root assets from deeper routes, no files outside the app folder, proxying (method, path, query, body, headers, status, errors), `502` for an unreachable service, WebSocket relay, `/healthz` |
| `tests/compose.test.ts` | `compose.yaml` without Docker:<br>- every service under `data-wizard/services` has a container, each with a healthcheck;<br>- services bind `0.0.0.0` and reach each other and Postgres by name (no `localhost`);<br>- Postgres mounts, the volume, and its port;<br>- web routes cover every service, and the app is built with `/` for every service URL `config.ts` requires;<br>- the override variables;<br>- every image tag is pinned;<br>- `.dockerignore` covers the right files. |
| `smoke.sh` | The running stack, through the web server: the app, a page route, every service's health, and the seeded user |

## Dependencies
- **Docker** with Compose v2.
- **Images:**
  - `oven/bun:1.4.5-alpine`, the same Bun version as development;
  - `postgres:18.7-alpine`, the same as the development database.
- **No new code packages.** `docker/package.json` holds only the usual dev tools (TypeScript, ESLint, `@types/bun`) for the web server's checks.
