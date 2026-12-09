# Data Wizard App

The Data Wizard frontend: a TypeScript React app with React Router and Ant Design. Bun is the package manager, dev server, bundler and test runner.

What works today:
- Emulated sign-in (email lookup; the password is ignored)
- App shell: sticky header with Home, Explorer and Status tabs, user settings on the right, sticky footer, and a hamburger drawer on mobile
- User settings: dark mode, dev mode, Connections (warehouse connections, through the users service), Open Router Key form (model and key, saved encrypted by the users service), Sign out
- Landing page showing the project's root README as a formatted document (links to repo files open on GitHub), a Warehouse Explorer (pick a warehouse, browse schemas and tables, see columns, view sample rows), and a dev-mode-only Status page showing each service's health (polled every 5 seconds)

User data comes from the [users service](../services/users/README.md) and the `data-wizard` database. Warehouse data comes from the [warehouse service](../services/warehouse/README.md). The [agent service](../services/agent/README.md) is connected for its health check only (shown on the Status page); chat comes later. Data quality checks (right-click → Evaluate in the Explorer) go through the [data quality service](../services/dataQuality/README.md), and fixes (right-click → Fix, the Original / Virtual toggle, Approve, Rollback, Reset, Export) through the [transform service](../services/transform/README.md). None of the services is secure (POC); run them locally only. Set `PUBLIC_USE_MOCK_SERVICES=true` to use in-memory mocks instead, with no database or service needed.

## Quick start

```sh
bun install                                    # from the repository root: dependencies and .env files
bun start                                      # the database, every service, and the app: http://localhost:3000
bun run --filter './data-wizard/app' dev       # or only the app (with PUBLIC_USE_MOCK_SERVICES=true, nothing else is needed)
```

`bun reset` (repository root) recreates the database from scratch. See [scripts/dev/README.md](../../scripts/dev/README.md) for every root command. Sign in as the default user, `loren.brown@data-wizard.demo`, with any password. The mock adds `analyst@data-wizard.demo` (dev mode off) and `engineer@data-wizard.demo` (dev mode on).

## Scripts

| Command | What it does |
|---|---|
| `bun run dev` | Dev server with hot reload (`src/server.ts`). Output goes to the console and is appended to `logs/dev.log` (git-ignored; delete it to start fresh). |
| `bun run build` | Clears `dist/` and builds a minified bundle into it |
| `bun test` | Runs all tests |
| `bun run lint` | ESLint (strict type-checked rules) |
| `bun run typecheck` | `tsc --noEmit` |
| `bun run check` | Typecheck, lint, then tests |

## Configuration

`bun run dev` and `bun run build` load `.env.example` first and then `.env` (`--env-file=.env.example --env-file=.env`). A value is resolved in this order, first match wins:

1. Shell environment (e.g. `APP_PORT=4000 bun run dev`)
2. `.env`: your local overrides; git ignores it, and it can be missing
3. `.env.example`: the committed defaults

The dev scripts also create `.env` from `.env.example` if it is missing, so you have a file to edit. `bun test` loads only `.env.example` (`tests/helpers/setup-env.ts`), never your `.env`, so tests behave the same on every machine.

The code has no fallback values. If a variable is missing or invalid, the dev server and the app stop with an `EnvConfigError` naming it (see `src/env-errors.ts`).

| Variable | `.env.example` value | Used by | Meaning |
|---|---|---|---|
| `APP_HOST` | `localhost` | dev server | Bind address |
| `APP_PORT` | `3000` | dev server | Port |
| `PUBLIC_USE_MOCK_SERVICES` | `false` | browser | `true` switches to the in-memory mocks |
| `PUBLIC_USER_SERVICE_URL` | `http://localhost:4001` | browser | Users service base URL |
| `PUBLIC_WAREHOUSE_SERVICE_URL` | `http://localhost:4002` | browser | Warehouse service base URL |
| `PUBLIC_AGENT_SERVICE_URL` | `http://localhost:4003` | browser | Agent service base URL |
| `PUBLIC_DATA_QUALITY_SERVICE_URL` | `http://localhost:4004` | browser | Data quality service base URL |
| `PUBLIC_TRANSFORM_SERVICE_URL` | `http://localhost:4005` | browser | Transform service base URL |
| `PUBLIC_REPOSITORY_URL` | `https://github.com/Loren-Brown/Data-Wizard/blob/main` | browser | Where the landing page's README links open repository files |

Only `PUBLIC_*` variables reach the browser bundle (see `bunfig.toml` and the `build` script). [src/config.ts](src/config.ts) reads them and checks that each is set and valid.

## Structure

```mermaid
flowchart TD
  main[main.tsx] --> providers[AppProviders]
  providers --> session[SessionProvider]
  session --> theme[ConfigProvider + antd App]
  theme --> router[RouterProvider]
  router --> guards[routing/guards]
  guards --> layout[layout/AppLayout]
  guards --> signin[views/sign-in]
  layout --> views[views/*]
  layout --> settings[components/user-settings-menu]
  layout --> openaikey[components/open-ai-key-modal]
  layout --> connections[components/connections-modal]
  session --> client[services/user UserClient]
  providers --> services[ServicesContext: UserClient + WarehouseClient + AgentClient + DataQualityClient]
  services --> views
```

| Path | Contents | Docs |
|---|---|---|
| `src/main.tsx` | Browser entry point | |
| `src/server.ts` | Bun dev server; serves `public/index.html` on every path | |
| `src/AppProviders.tsx` | Session and theme providers | |
| `src/config.ts` | Browser configuration | |
| `src/router.tsx`, `src/routing/` | Route table and guards | [routing](src/routing/README.md) |
| `src/layout/` | App shell | [layout](src/layout/README.md) |
| `src/components/` | Custom components | [settings menu](src/components/user-settings-menu/README.md), [Open Router key form](src/components/open-ai-key-modal/README.md), [Connections](src/components/connections-modal/README.md), [Markdown reader](src/components/markdown-document/README.md) |
| `src/views/` | One folder per page | [views](src/views/README.md) |
| `src/state/` | Session context and storage, the data quality cache, and the transform state | |
| `src/theme/` | Ant Design theme selection | |
| `src/services/user/` | Users service integration | [users service client](src/services/user/README.md) |
| `src/services/warehouse/` | Warehouse service integration | [warehouse service client](src/services/warehouse/README.md) |
| `src/services/agent/` | Agent service integration (health only) | [agent service client](src/services/agent/README.md) |
| `src/services/data-quality/` | Data quality service integration | [data quality client](src/services/data-quality/README.md) |
| `src/services/transform/` | Transform service integration | [transform client](src/services/transform/README.md) |
| `src/services/health/` | Health polling for the Status page | [service health](src/services/health/README.md) |
| `tests/helpers/` | Shared test setup and helpers (test files live next to the code in `src/**/tests/`) | [tests](tests/README.md) |

## Dependencies

All packages are listed with versions and approval status in [/DEPENDENCIES.md](../../DEPENDENCIES.md). Runtime: `react`, `react-dom`, `react-router`, `antd`, `@ant-design/icons`, `marked`.
