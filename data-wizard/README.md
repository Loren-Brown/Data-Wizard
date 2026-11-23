# data-wizard/

Bun workspace for the Data Wizard POC. Run `../setup.sh` from the repo root to build and
start everything from scratch (re-running resets containers and data).

## Components
| Path | What | Docs |
| --- | --- | --- |
| `app/` | React + react-router + Ant Design frontend (Vite) | [README](app/README.md) |
| `services/common` | Shared Express app/config helpers | [README](services/common/README.md) |
| `services/agent` | LLM agent (OpenAI SDK -> OpenRouter), port 4001 | [README](services/agent/README.md) |
| `services/trino` | SQL function/view CRUD via Trino, port 4002 | [README](services/trino/README.md) |
| `services/user` | Users (Postgres `users` database), port 4003 | [README](services/user/README.md) |
| `services/warehouse` | Warehouse interface via `pg`, port 4004 | [README](services/warehouse/README.md) |
| `services/data-quality` | Data quality checks via Trino, port 4005 | [README](services/data-quality/README.md) |
| `database/` | Postgres container (`warehouse` + `users` databases, per-service roles) + CSV ingestion + AI schemas | [README](database/README.md) |
| `trino/` | Trino container (`warehouse` + `memory` catalogs) | [README](trino/README.md) |
| `scripts/` | Shared bash helpers (`lib.sh`) | [README](scripts/README.md) |

## Containers
```mermaid
flowchart LR
  subgraph net [data-wizard-net]
    trino["data-wizard-trino :8080"]
    subgraph pg ["data-wizard-postgres :5432"]
      whdb[("warehouse")]
      usersdb[("users")]
    end
  end
  trino -->|"PostgreSQL connector (warehouse_svc)"| whdb
  whsvc["services/warehouse"] -->|warehouse_svc| whdb
  usersvc["services/user"] -->|users_svc| usersdb
```
Each service role can connect only to its own database.

Postgres and Trino are separate Compose stacks (`database/` and `trino/`) joined by the
external `data-wizard-net` network. Scripts use Docker if `docker compose` works, otherwise
Podman (`CONTAINER_RUNTIME` overrides).

## Workspace commands (run here)
| Command | Purpose |
| --- | --- |
| `bun install` | Install all workspace dependencies. |
| `bun run build` | Type-check every package and build the app. |
| `bun run lint` | ESLint (typescript-eslint strict + stylistic, prettier-compatible). |
| `bun run test` | `bun test` in every package (use this, not bare `bun test`, so the app's happy-dom preload applies). |
| `bun run dev` | Start the app and all services in watch mode. |
| `bun run check` | build + lint + test (what the pre-commit hook runs). |

## Conventions
- One `.env` per directory, created from the committed `.env.example`; `.env` is gitignored.
- Each component has a `plan.md` of agreed test cases and a `README.md` design doc.
- Commits are gated by `../.githooks/pre-commit` (enabled by `setup.sh` via `core.hooksPath`).
