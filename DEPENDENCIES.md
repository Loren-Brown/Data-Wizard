# Dependencies

A running list of every third-party dependency in Data Wizard. Update this file when you add,
remove, upgrade (major version), or change how a dependency is used (see `AGENTS.md`).

**Approval** is either `Approved` (approved by the developer, with the date or plan it came
from) or `Pending` (added and still waiting for developer approval).

Last updated: 2026-11-22

## Toolchain

| Name | Version | Codebase | Website | What it does / how it's used | Approval |
| --- | --- | --- | --- | --- | --- |
| Bun | 1.4.x | [oven-sh/bun](https://github.com/oven-sh/bun) | [bun.sh](https://bun.sh) | JavaScript runtime, package manager, and test runner. Runs every service and script, manages the `data-wizard/` workspace, and runs all unit tests through `bun test`. Installed with Homebrew. | Approved (POC plan) |
| Homebrew | latest | [Homebrew/brew](https://github.com/Homebrew/brew) | [brew.sh](https://brew.sh) | macOS package manager. Used to install Bun and the compose provider. Setup scripts print `brew install` hints when tools are missing. | Approved (2026-11-22) |
| Podman | 6.x | [containers/podman](https://github.com/containers/podman) | [podman.io](https://podman.io) | Container runtime used locally (Docker isn't installed). `scripts/lib.sh` picks Podman when `docker compose` isn't available and starts the Podman machine if it's stopped. | Approved (2026-11-22) |
| Docker Compose | 5.x | [docker/compose](https://github.com/docker/compose) | [docs.docker.com/compose](https://docs.docker.com/compose/) | Reads the `docker-compose.yml` files for the warehouse and Trino stacks. Podman uses it as its external compose provider (`podman compose`). Installed with `brew install docker-compose`. | Approved (2026-11-22) |
| Docker (optional) | any | [moby/moby](https://github.com/moby/moby) | [docker.com](https://www.docker.com) | Alternative runtime. If `docker compose` works, the scripts use Docker instead of Podman. Not required. | Approved (POC plan) |

## Container images

| Name | Version | Codebase | Website | What it does / how it's used | Approval |
| --- | --- | --- | --- | --- | --- |
| PostgreSQL (`docker.io/library/postgres`) | 16 | [postgres/postgres](https://github.com/postgres/postgres) ([image](https://github.com/docker-library/postgres)) | [postgresql.org](https://www.postgresql.org) | The mock databases container (`data-wizard-postgres`), with one login role per service. The `warehouse` database holds the CSV datasets, loaded into `raw_<dataset>` schemas with `COPY`, plus typed tables built from the committed `schemas/*.sql`. The `users` database holds the `users` table and the seeded default user. Defined in `data-wizard/database/docker-compose.yml`. | Approved (POC plan) |
| Trino (`docker.io/trinodb/trino`) | 484 | [trinodb/trino](https://github.com/trinodb/trino) | [trino.io](https://trino.io) | Query engine (`data-wizard-trino`). Reads the warehouse through the `warehouse` catalog (PostgreSQL connector) and stores transform views and functions in the `memory` catalog. Defined in `data-wizard/trino/docker-compose.yml`. | Approved (POC plan) |

## Frontend (`data-wizard/app`)

| Name | Version | Codebase | Website | What it does / how it's used | Approval |
| --- | --- | --- | --- | --- | --- |
| react | ^19.3 | [facebook/react](https://github.com/facebook/react) | [react.dev](https://react.dev) | UI library for the whole frontend. | Approved (POC plan) |
| react-dom | ^19.3 | [facebook/react](https://github.com/facebook/react) | [react.dev](https://react.dev) | Renders React into the browser DOM (`src/main.tsx`). | Approved (POC plan) |
| react-router-dom | ^7.18 | [remix-run/react-router](https://github.com/remix-run/react-router) | [reactrouter.com](https://reactrouter.com) | Client-side routing. `BrowserRouter` in the app and `MemoryRouter` in tests, with the `/`, `/warehouse`, and 404 routes in `src/App.tsx`. | Approved (POC plan) |
| antd | ^6.7 | [ant-design/ant-design](https://github.com/ant-design/ant-design) | [ant.design](https://ant.design) | Ant Design component library. Provides every UI component (ConfigProvider, App, Layout Header/Sider/Content, Menu, Breadcrumb, Flex, Descriptions, Card, Table, Result, Button, Badge, Tree, Alert, Empty, Spin, Typography, Form, Input, Avatar, Dropdown, Switch, message) plus `antd/dist/reset.css`, so the app needs no custom components or styling. It uses antd's Header-Sider layout, styled through antd props and theme tokens, and switches between `theme.defaultAlgorithm` and `theme.darkAlgorithm` for the user's dark-mode preference. | Approved (POC plan) |
| @ant-design/icons | ^6.3 | [ant-design/ant-design-icons](https://github.com/ant-design/ant-design-icons) | [ant.design/components/icon](https://ant.design/components/icon) | Official Ant Design icon set (MIT). Already a dependency of antd; declared directly so the app can import `UserOutlined` for the header's user `Avatar`. | Approved (2026-11-22) |
| vite (dev) | ^8.3 | [vitejs/vite](https://github.com/vitejs/vite) | [vite.dev](https://vite.dev) | Dev server and production bundler for the app (`bun run dev`, `bun run build`). Its dev-server proxy forwards `/api/<service>` to each backend service, so the app needs no CORS setup. | Approved (POC plan) |
| @vitejs/plugin-react (dev) | ^6.3 | [vitejs/vite-plugin-react](https://github.com/vitejs/vite-plugin-react) | [vite.dev](https://vite.dev/plugins/) | Vite plugin for React JSX transform and fast refresh (`vite.config.ts`). | Approved (POC plan) |
| @testing-library/react (dev) | ^16.3 | [testing-library/react-testing-library](https://github.com/testing-library/react-testing-library) | [testing-library.com](https://testing-library.com/docs/react-testing-library/intro/) | Renders components and queries them by role or text in `src/App.test.tsx`. | Approved (POC plan) |
| @testing-library/dom (dev) | ^10.4 | [testing-library/dom-testing-library](https://github.com/testing-library/dom-testing-library) | [testing-library.com](https://testing-library.com/docs/dom-testing-library/intro) | Required peer dependency of `@testing-library/react`. Provides the DOM queries (`getByRole`, etc.). | Approved (2026-11-22) |
| @happy-dom/global-registrator (dev) | ^21.0 | [capricorn86/happy-dom](https://github.com/capricorn86/happy-dom) | [happy-dom wiki](https://github.com/capricorn86/happy-dom/wiki) | Registers a happy-dom browser environment (`window`, `document`) as globals for `bun test`, preloaded by `app/bunfig.toml`. This is happy-dom's official package for Bun, used in place of the bare `happy-dom` package. | Approved (2026-11-22) |
| @types/react, @types/react-dom (dev) | ^19.3 | [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped) | [definitelytyped.org](https://definitelytyped.org) | TypeScript type definitions for React and React DOM. | Approved (2026-11-22) |

## Backend (`data-wizard/services`)

| Name | Version | Codebase | Website | What it does / how it's used | Approval |
| --- | --- | --- | --- | --- | --- |
| express | ^5.3 | [expressjs/express](https://github.com/expressjs/express) | [expressjs.com](https://expressjs.com) | HTTP framework for all five services, wrapped by `services/common` (`createServiceApp` with the health route and JSON 404). | Approved (POC plan) |
| zod | ^4.6 | [colinhacks/zod](https://github.com/colinhacks/zod) | [zod.dev](https://zod.dev) | Schema validation. Each service parses and validates its `.env` config through `parseConfig` in `services/common`. | Approved (POC plan) |
| openai | ^7.62 | [openai/openai-node](https://github.com/openai/openai-node) | [platform.openai.com](https://platform.openai.com/docs/libraries) | OpenAI SDK, pointed at OpenRouter's OpenAI-compatible API. Used by `services/agent` (`createLlmClient`) and by `database/src/generate-schemas.ts` to generate typed DDL. | Approved (POC plan) |
| trino-client | ^0.2 | [trinodb/trino-js-client](https://github.com/trinodb/trino-js-client) | [trino.io](https://trino.io) | Official Trino JavaScript client. Used by `services/trino` (memory catalog transforms) and `services/data-quality` (warehouse catalog checks). | Approved (POC plan) |
| pg | ^8.23 | [brianc/node-postgres](https://github.com/brianc/node-postgres) | [node-postgres.com](https://node-postgres.com) | PostgreSQL client. `services/warehouse` creates a lazy `pg.Pool` to the `warehouse` database as `warehouse_svc`, and `services/user` creates one to the `users` database as `users_svc`. | Approved (POC plan) |
| @types/express (dev) | ^5.0 | [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped) | [definitelytyped.org](https://definitelytyped.org) | TypeScript type definitions for Express. | Approved (2026-11-22) |
| @types/pg (dev) | ^8.23 | [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped) | [definitelytyped.org](https://definitelytyped.org) | TypeScript type definitions for `pg`. | Approved (2026-11-22) |

## Workspace tooling (`data-wizard/` root)

| Name | Version | Codebase | Website | What it does / how it's used | Approval |
| --- | --- | --- | --- | --- | --- |
| typescript (dev) | ^6 | [microsoft/TypeScript](https://github.com/microsoft/TypeScript) | [typescriptlang.org](https://www.typescriptlang.org) | Type checker. Every package's `build` script runs `tsc`. Pinned to 6.x because typescript-eslint doesn't support TypeScript 7 yet. | Approved (POC plan) |
| eslint (dev) | ^10.15 | [eslint/eslint](https://github.com/eslint/eslint) | [eslint.org](https://eslint.org) | Linter for all TypeScript in the workspace (`bun run lint`). Runs in the pre-commit hook. | Approved (POC plan) |
| typescript-eslint (dev) | ^8.73 | [typescript-eslint/typescript-eslint](https://github.com/typescript-eslint/typescript-eslint) | [typescript-eslint.io](https://typescript-eslint.io) | TypeScript parser and rules for ESLint. `eslint.config.js` uses its `strict` and `stylistic` presets. | Approved (POC plan) |
| eslint-config-prettier (dev) | ^10.1 | [prettier/eslint-config-prettier](https://github.com/prettier/eslint-config-prettier) | [prettier.io](https://prettier.io) | Turns off ESLint formatting rules that would conflict with Prettier. | Approved (POC plan) |
| @types/bun (dev) | ^1.4 | [oven-sh/bun](https://github.com/oven-sh/bun/tree/main/packages/bun-types) | [bun.sh](https://bun.sh/docs/typescript) | TypeScript types for Bun APIs (`Bun.spawn`, `bun:test`). Referenced by `tsconfig.base.json`. | Approved (2026-11-22) |

## External services

| Name | Codebase | Website | What it does / how it's used | Approval |
| --- | --- | --- | --- | --- |
| OpenRouter | n/a (hosted service) | [openrouter.ai](https://openrouter.ai) | LLM hosting behind an OpenAI-compatible API. Used by `services/agent` and the warehouse schema generator. Configured with `OPENROUTER_*` variables in `.env`. | Approved (POC plan) |

## Approved but not used

| Name | Codebase | Website | Why it's not used |
| --- | --- | --- | --- |
| dotenv | [motdotla/dotenv](https://github.com/motdotla/dotenv) | [dotenvx.com](https://dotenvx.com) | Bun already loads `.env` from the working directory, so this package isn't needed. |
| Jest | [jestjs/jest](https://github.com/jestjs/jest) | [jestjs.io](https://jestjs.io) | Replaced by Bun's built-in test runner. |
