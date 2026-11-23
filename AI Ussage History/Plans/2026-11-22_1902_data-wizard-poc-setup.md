---
name: Data Wizard POC Setup
created: 2026-11-22T19:02:00-08:00
status: in-progress
source: ~/.cursor/plans/data_wizard_poc_setup_66ab5c31.plan.md
overview: "Scaffold the Data Wizard POC monorepo under data-wizard/: a Postgres mock warehouse and a Trino query layer in separate containers and directories, a React/Ant Design frontend, five stubbed Node/Express services, and repo-level tooling (Bun, ESLint, commit gates, idempotent setup.sh), all compliant with AGENTS.md."
todos:
  - id: repo-scaffold
    content: Create data-wizard/ Bun workspace (root package.json with workspaces), shared tsconfig, ESLint flat config (typescript-eslint), and per-directory .env.example files. Update root .gitignore (validate contents with dev).
  - id: ai-usage-docs
    content: At execution start, copy this plan into 'AI Ussage History/Plans/<timestamp>_data-wizard-poc-setup.md' (tagged date/time + status) and append driving prompts to 'AI Ussage History/prompts.log' in logfmt with complexity/impact/timestamp tags.
  - id: warehouse-postgres
    content: "In data-wizard/warehouse: add docker-compose.yml (postgres:16 ONLY, joined to external data-wizard-net), .env.example, bash scripts to start/reset the container, and an ingestion script loading the CSV example datasets (employee, MovieLens, Olympics) into raw tables via Postgres COPY. xlsx workbooks are ignored."
  - id: warehouse-ai-schema
    content: Add a schema-generation script that samples each dataset, calls the agent (OpenRouter) to propose typed CREATE TABLE DDL, and writes it to warehouse/schemas/ (committed for deterministic setup; regeneration optional).
  - id: trino-setup
    content: "In data-wizard/trino: add its own docker-compose.yml (trinodb/trino ONLY, joined to external data-wizard-net), .env.example, catalog/warehouse.properties PostgreSQL connector pointing at the warehouse Postgres container by name, and bash scripts to start/reset and smoke-test connectivity (query a raw table through Trino)."
  - id: frontend-app
    content: "In data-wizard/app: scaffold Vite + React + TypeScript + react-router, wire Ant Design with one example routed view, add ESLint config and a @testing-library/react smoke test (bun test), plus plan.md and README design doc."
  - id: services-stub
    content: "In data-wizard/services: stub agent, trino, user, warehouse, data-quality as Express+TS packages (health route each), with shared ESLint, a bun test smoke test, .env.example, plan.md (initial test cases), and README design doc per service."
  - id: repo-gates-setup
    content: Add native git hooks via core.hooksPath that block commits on failed build/lint/test, and author root idempotent setup.sh that creates data-wizard-net, resets and starts the warehouse stack then the trino stack (down -v / up -d), ingests data, installs, builds, tests, and runs the full app.
---

# Data Wizard POC Setup

Expands the "Developer Plan" in [DEV_PLAN.md](../../DEV_PLAN.md) into a concrete, idempotent setup. Resolves the SQLite/Trino incompatibility by using a **Postgres container as the warehouse** (queried through Trino's official PostgreSQL connector), and standardizes on **Bun's built-in test runner** (no Jest). Postgres and Trino run as **separate Compose stacks in separate directories**.

## Execution-time decisions (2026-11-22 19:04)
- Bun is installed via Homebrew. Every setup script checks for `bun` and tells the user how to install it if missing.
- Container runtime: Podman is the local runtime (Docker is not installed). Scripts detect the runtime (`docker` preferred if present, otherwise `podman`) and call `<runtime> compose`. The Podman machine is started if stopped, and `docker-compose` is installed via Homebrew as Podman's compose provider.
- (19:11) Only CSV datasets are imported (employee, MovieLens, Olympics). The bookshop `.xlsx` workbooks are ignored, so there is no conversion step and no committed `warehouse/data/` directory; CSVs are extracted from the read-only `Example Datasets/` zips into a gitignored cache at ingest time.

## Key decisions (corrections to DEV_PLAN)
- Warehouse engine: **Postgres container** instead of SQLite (Trino has no official SQLite connector; confirmed via [trinodb/trino#27768](https://github.com/trinodb/trino/pull/27768)).
- Testing: **`bun test`** everywhere; drop Jest.
- Fix location typo in DEV_PLAN: frontend is `data-wizard/app` (DEV_PLAN said `trino`).
- **Separate containers and directories:** Postgres lives in `data-wizard/warehouse` (its own `docker-compose.yml`, Postgres only); Trino lives in `data-wizard/trino` (its own `docker-compose.yml`, Trino only). Trino is the query layer, not warehouse config, so it sits outside `warehouse/`.
- **Shared external network `data-wizard-net`:** since the two stacks no longer share an implicit Compose network, both join this pre-created external network. Trino's catalog reaches Postgres by container name over it. `setup.sh` creates the network idempotently.
- Startup order: Postgres stack first (wait for healthy), then Trino stack.
- Orchestration: **Compose** (off-the-shelf) driven by thin bash scripts, matching the "setup bash scripts" intent.
- Commit gates: native `core.hooksPath` git hooks (zero extra dependency) rather than Husky.

## Proposed structure
```
data-wizard/
  app/                      # React + TS + react-router + Ant Design (Vite)
  services/
    agent/                  # LLM agent (OpenAI SDK -> OpenRouter)
    trino/                  # SQL function/view CRUD via trino-client
    user/                   # mock auth/session
    warehouse/              # warehouse interface (pg)
    data-quality/           # quality checks on source/transformed tables
  warehouse/
    docker-compose.yml      # postgres ONLY, joins data-wizard-net
    scripts/                # start/ingest/reset bash scripts
    schemas/                # AI-generated + committed DDL per dataset
    .cache/                 # gitignored; CSVs extracted from Example Datasets zips
    .env.example
  trino/
    docker-compose.yml      # trino ONLY, joins data-wizard-net
    catalog/
      warehouse.properties  # PostgreSQL connector -> warehouse postgres container
    scripts/                # start/reset + connectivity smoke test
    .env.example
package.json                # Bun workspace root
setup.sh                    # master idempotent setup/reset
```

## Architecture
```mermaid
flowchart LR
  browser["React app (Ant Design)"]
  agent["services/agent"]
  trinoSvc["services/trino"]
  userSvc["services/user"]
  whSvc["services/warehouse"]
  dq["services/data-quality"]
  openrouter["OpenRouter"]

  subgraph net [data-wizard-net external network]
    subgraph trinoStack [data-wizard/trino compose]
      trinoEngine["Trino container"]
    end
    subgraph pgStack [data-wizard/warehouse compose]
      pg["Postgres container"]
    end
  end

  browser --> agent
  browser --> trinoSvc
  browser --> userSvc
  browser --> whSvc
  browser --> dq
  agent --> openrouter
  trinoSvc --> trinoEngine
  dq --> trinoEngine
  whSvc --> pg
  trinoEngine -->|"PostgreSQL connector"| pg
```

## Dependencies to approve (AGENTS.md requires dev approval)
- Toolchain: Bun (Homebrew), Podman + docker-compose provider (Homebrew)
- Containers: `postgres:16`, `trinodb/trino`
- Frontend: `react`, `react-dom`, `react-router-dom`, `antd`, `vite`, `@vitejs/plugin-react`, `typescript`
- Backend: `express`, `pg`, `trino-client`, `openai`, `zod`, `dotenv`
- Lint: `eslint`, `typescript-eslint`, `eslint-config-prettier`
- Tests: `bun test` (built-in) + `@testing-library/react` + `happy-dom` for component tests
- Ingestion: no parser dependency; CSV datasets load via Postgres `COPY`. xlsx workbooks are ignored.

## AI-usage compliance (AGENTS.md)
- This copy is tagged with creation date/time and a `status` field (flip to `implemented` or `abandoned` at close-out).
- Driving prompts are appended to `AI Ussage History/prompts.log` (logfmt), each tagged `complexity`, `impact`, and local timestamp.
- Each new service/app ships a `plan.md` listing initial test cases for dev sign-off before feature code, and a README-style design doc per AGENTS.md (including `warehouse/` and `trino/`).

## Setup flow (`setup.sh`, idempotent)
1. Check prerequisites (`bun`, container runtime + compose); print install instructions if missing.
2. Copy any missing `.env` from committed `.env.example` (one `.env` per `data-wizard` subdir, including `warehouse/` and `trino/`).
3. Create the `data-wizard-net` network if missing.
4. Warehouse: `compose -f data-wizard/warehouse/docker-compose.yml down -v && up -d`; wait for Postgres health; apply committed `schemas/` DDL and ingest datasets.
5. Trino: `compose -f data-wizard/trino/docker-compose.yml down -v && up -d`; wait for Trino ready; run the connectivity smoke test (query a raw table through the `warehouse` catalog).
6. `bun install` at the workspace root; `bun run build`, `bun run lint`, `bun test`.
7. Start services + app (concurrently) and print local URLs.
