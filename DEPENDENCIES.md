# Dependencies

Every package, toolchain, container image, or external service the project uses. Update this file in the same change that adds, removes, upgrades (major), or changes how a dependency is used.

**Approval status:** `Approved` = approved by the developer. `Pending` = added, awaiting approval.

## Toolchain

| Name | Version | Links | What it does / how it's used | Approval |
|---|---|---|---|---|
| Bun | 1.4.5 | [code](https://github.com/oven-sh/bun) · [site](https://bun.sh) | Package manager, dev server, bundler, and test runner for `data-wizard/app`, and the runner for the root local dev commands (`bun install`, `bun start`, …; see `scripts/dev/README.md`). Also runs the database tests with its built-in Postgres client (`Bun.sql`). | Approved |
| Docker Desktop | 29.9.3 (engine) | [code](https://github.com/docker) · [site](https://www.docker.com/products/docker-desktop/) | Runs the local Postgres container (`scripts/dev/databases/setup.sh`, via `bun start` / `bun reset`). Free for personal and small-business use; not open source. | Approved |

## Container images

| Name | Version | Links | What it does / how it's used | Approval |
|---|---|---|---|---|
| postgres (official) | 18.7-alpine | [code](https://github.com/docker-library/postgres) · [site](https://hub.docker.com/_/postgres) | Local dev database. Hosts `data-wizard` (app data) and `demo-warehouse` (example CSVs). See `scripts/dev/databases/`. | Approved |

## Backend: `data-wizard/services/users`

No runtime dependencies: HTTP is `Bun.serve` and Postgres is `Bun.sql`. Dev packages are shared with the app at the same versions: typescript 6.0.3, eslint 10.16.0, typescript-eslint 8.74.0, @eslint/js 10.0.1, globals 17.14.0 and @types/bun 1.4.5. Their approval status is in the app tables below.

## Backend: `data-wizard/services/warehouse`

No runtime dependencies: HTTP is `Bun.serve`, the users service is called with `fetch`, and warehouses are read with `Bun.sql`. Dev packages are the same as the users service's, at the same versions.

## Backend: `data-wizard/services/dataQuality`

No runtime dependencies: HTTP is `Bun.serve`, the users, warehouse, and agent services are called with `fetch` and Bun's built-in `WebSocket`, and results are stored with `Bun.sql`. Dev packages are the same as the users service's, at the same versions.

## Backend: `data-wizard/services/transform`

No runtime dependencies: HTTP is `Bun.serve`, the users, warehouse, data quality, and agent services are called with `fetch` and Bun's built-in `WebSocket`, change sets are stored with `Bun.sql`, `macros.yaml` is parsed with `Bun.YAML`, and the dbt export is packed with `Bun.Archive`. Dev packages are the same as the users service's, at the same versions.

## Backend: `data-wizard/services/agent`

HTTP and WebSockets are `Bun.serve`, the users and warehouse services are called with `fetch`, and `getData` queries use `Bun.sql`. Dev packages are the same as the users service's, at the same versions.

| Name | Version | Links | What it does / how it's used | Approval |
|---|---|---|---|---|
| @openai/agents | 0.22.0 | [code](https://github.com/openai/openai-agents-js) · [site](https://openai.github.io/openai-agents-js/) | OpenAI Agents SDK: the Gandolf agent, streamed runs, session memory, the MCP client, and the scripted test model (`@openai/agents/testing`). Pointed at OpenRouter's Chat Completions API. Brings in `@openai/agents-core`, `-openai`, `-realtime`, and `openai`. MIT. | Approved |
| zod | 4.6.7 | [code](https://github.com/colinhacks/zod) · [site](https://zod.dev) | Tool input schemas for the MCP server; a required peer dependency of the Agents SDK. MIT. | Approved |
| @modelcontextprotocol/server | 2.4.0 | [code](https://github.com/modelcontextprotocol/typescript-sdk) · [site](https://modelcontextprotocol.io) | The internal MCP tool server (`McpServer`, `createMcpHandler`, fetch-based). Brings in `@modelcontextprotocol/core`. Apache-2.0. | Approved |
| @modelcontextprotocol/client | 2.4.0 | [code](https://github.com/modelcontextprotocol/typescript-sdk) · [site](https://modelcontextprotocol.io) | Optional peer dependency of the Agents SDK, required by its `MCPServerStreamableHttp` client. Brings in `jose`, `eventsource`, `cross-spawn`, `pkce-challenge`. Apache-2.0. | Approved |

## Frontend: `data-wizard/app`

### Runtime

| Name | Version | Links | What it does / how it's used | Approval |
|---|---|---|---|---|
| react | 19.3.1 | [code](https://github.com/facebook/react) · [site](https://react.dev) | UI library. | Approved |
| react-dom | 19.3.1 | [code](https://github.com/facebook/react) · [site](https://react.dev) | Renders React into the browser DOM. | Approved |
| react-router | 8.5.3 | [code](https://github.com/remix-run/react-router) · [site](https://reactrouter.com) | Client routing in data mode (`createBrowserRouter`); route guards. | Approved |
| antd | 6.7.2 | [code](https://github.com/ant-design/ant-design) · [site](https://ant.design) | UI toolkit: layout, menus, forms, modals, theming (dark mode via `darkAlgorithm`). | Approved |
| marked | 18.2.1 | [code](https://github.com/markedjs/marked) · [site](https://marked.js.org) | Markdown parser for the landing page's README reader (`components/markdown-document`). No dependencies of its own. MIT. | Approved |
| @ant-design/icons | 6.3.4 | [code](https://github.com/ant-design/ant-design-icons) · [site](https://ant.design/components/icon) | Icons used in the header, menus, and footer. | Approved |

### Development

| Name | Version | Links | What it does / how it's used | Approval |
|---|---|---|---|---|
| typescript | 6.0.3 | [code](https://github.com/microsoft/TypeScript) · [site](https://www.typescriptlang.org) | Strict type checking (`bun run typecheck`). Held at 6.0.x because typescript-eslint supports `<6.1`. | Approved |
| @types/react | 19.3.3 | [code](https://github.com/DefinitelyTyped/DefinitelyTyped) | React type definitions. | Approved |
| @types/react-dom | 19.3.0 | [code](https://github.com/DefinitelyTyped/DefinitelyTyped) | React DOM type definitions. | Approved |
| eslint | 10.16.0 | [code](https://github.com/eslint/eslint) · [site](https://eslint.org) | Linter (`bun run lint`). | Approved |
| typescript-eslint | 8.74.0 | [code](https://github.com/typescript-eslint/typescript-eslint) · [site](https://typescript-eslint.io) | Strict type-checked TypeScript lint rules. | Approved |
| eslint-plugin-react-hooks | 7.1.1 | [code](https://github.com/facebook/react/tree/main/packages/eslint-plugin-react-hooks) | Enforces the Rules of Hooks. | Approved |
| @testing-library/react | 16.3.3 | [code](https://github.com/testing-library/react-testing-library) · [site](https://testing-library.com) | Renders components in tests and queries them by role and label. | Approved |
| @testing-library/user-event | 14.6.13 | [code](https://github.com/testing-library/user-event) · [site](https://testing-library.com) | Simulates clicks, typing, and paste in tests. | Approved |
| @happy-dom/global-registrator | 21.0.4 | [code](https://github.com/capricorn86/happy-dom) | Provides a browser DOM for `bun test` (preloaded in `bunfig.toml`). | Approved |
| @types/bun | 1.4.5 | [code](https://github.com/oven-sh/bun) | Types for `bun:test`, `Bun.serve`, and `process.env`. | **Pending** |
| @eslint/js | 10.0.1 | [code](https://github.com/eslint/eslint) | ESLint's recommended base rules, used in `eslint.config.js`. | **Pending** |
| globals | 17.14.0 | [code](https://github.com/sindresorhus/globals) | Browser global names for ESLint. | **Pending** |
| @testing-library/dom | 10.4.2 | [code](https://github.com/testing-library/dom-testing-library) | Required peer dependency of @testing-library/react. | **Pending** |

## Containers: `compose.yaml` and `docker/`

`docker compose up --build` runs the whole project (see [docker/README.md](docker/README.md)). It adds no code packages: the web container's server (`docker/web-server.ts`) uses only Bun built-ins. `docker/package.json` holds the same dev tools as the services (TypeScript, ESLint, `@types/bun`, `typescript-eslint`, `@eslint/js`, `globals`), at the same versions, for its checks.

| Image | Tag | Links | How it's used | Approval |
|---|---|---|---|---|
| oven/bun | 1.4.5-alpine | [image](https://hub.docker.com/r/oven/bun) · [site](https://bun.sh) | Base of the services image and the web image (build and run); the same Bun version as development. MIT. | Approved |
| postgres | 18.7-alpine | [image](https://hub.docker.com/_/postgres) · [site](https://www.postgresql.org) | Both databases; the same image as the development container (`scripts/dev/databases`). PostgreSQL License. | Approved |

