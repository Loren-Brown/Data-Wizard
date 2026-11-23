# database/

Mock databases: a single Postgres 16 container (`data-wizard-postgres`) holding two databases,
plus Bun tooling that loads the CSV example datasets and applies AI-generated typed schemas.
Trino lives in [`../trino`](../trino) and reaches this container over the shared
`data-wizard-net` network.

| Database | Contents | Login role | Used by |
| --- | --- | --- | --- |
| `warehouse` (`POSTGRES_DB`) | Raw and typed example datasets | `warehouse_svc` (read-only) | `services/warehouse`, Trino `warehouse` catalog |
| `users` | `users` table with a default user | `users_svc` (owner) | `services/user` |

The admin role (`POSTGRES_USER`, `wizard`) is used only by the scripts here (ingest, schemas,
verify). Each service role can connect only to its own database: `REVOKE CONNECT ... FROM
PUBLIC` plus a single `GRANT CONNECT`. Postgres still lets any role list database *names* in
`pg_database`, but neither service role can open the other's database.

## Layout
| Path | Purpose |
| --- | --- |
| `docker-compose.yml` | Postgres only. Mounts `init/` and `users/`. Joins the external `data-wizard-net` network. |
| `.env.example` | Admin credentials/port, service role passwords, optional OpenRouter settings. Copied to `.env` by the scripts. |
| `init/01-roles-and-users.sh` | Run by the Postgres entrypoint on a fresh volume only. Creates `warehouse_svc` and `users_svc`, the `users` database, and the connect grants. Sets default privileges so every schema and table the admin creates later is readable by `warehouse_svc`. Then loads `users/`. |
| `users/schema.sql` | `users` table: `id`, `first_name`, `last_name`, `email` (unique), `dark_mode`, `dev_mode`. Uses `ADD COLUMN IF NOT EXISTS` so existing volumes pick up new columns. |
| `users/seed.sql` | Default user Loren Brown (`loren.brown@realfakedomain.com`, dark mode and dev mode on). Idempotent. |
| `scripts/apply-users.sh` | Apply `users/schema.sql` + `seed.sql` as `users_svc`. Called by `start.sh`. |
| `scripts/start.sh` | Ensure network + `.env`, `compose up -d`, wait for `pg_isready`, then `apply-users.sh`. |
| `scripts/reset.sh` | `compose down -v` then `start.sh` (clean volume, so `init/` runs again). |
| `scripts/ingest.sh` | Load CSVs into raw tables, then run `apply-schemas.sh`. |
| `scripts/apply-schemas.sh` | Apply each `schemas/*.sql` in its own transaction; warn on failure. |
| `scripts/verify.sh` | Integration check: `warehouse_svc` reads ingested rows, `users_svc` sees the default user with dark mode on, and each role is refused by the other's database. Logs in over TCP so password auth applies. |
| `scripts/generate-schemas.sh` | Ask the LLM for typed DDL per raw table; writes `schemas/`. `--force` regenerates. |
| `scripts/stop.sh` | `compose down` (keeps the volume). |
| `src/` | TypeScript ingestion and schema-generation code (unit tested). |
| `schemas/` | Committed typed DDL, one file per raw table (`<dataset>__<table>.sql`). |
| `.cache/` | Gitignored. Line-ending-normalized copies of CSVs that use CR-only newlines (`COPY` can't parse them). |

## Warehouse data model
- **Raw layer:** `raw_<dataset>.<table>`, every column `text`, loaded verbatim via `COPY`.
  Column and table names are snake-cased from the CSV header and file name.
- **Typed layer:** `<dataset>.<table>`, created by the committed `schemas/*.sql`. Each file
  drops/recreates its table and populates it with defensive casts from the raw table.

| Dataset | Source in `Example Datasets/` | Raw tables |
| --- | --- | --- |
| `employee` | `Messy_Employee_dataset.csv` | `messy_employee_dataset` |
| `movielens` | `ml-latest-small/` | `links`, `movies`, `ratings`, `tags` |
| `olympics` | `olympic-athletes-and-results/` | `athlete_events`, `noc_regions` |

Only CSV files are ingested; anything else (xlsx, README.txt) is ignored. Override the source
directory with `DATASETS_DIR`.

## Connection
`postgresql://<role>:<password>@localhost:$POSTGRES_PORT/<database>` from the host, or host
`data-wizard-postgres` port `5432` from containers on `data-wizard-net`.

Changing a role password in `.env` only takes effect after `scripts/reset.sh`, because
`init/` runs on a fresh volume only. Keep the matching service `.env` files in sync.

## Container runtime
Scripts use `../scripts/lib.sh`, which picks `docker` when `docker compose` works and
otherwise `podman` (set `CONTAINER_RUNTIME` to override).

## Tests
`bun test` covers `src/` (see [plan.md](plan.md)). `scripts/verify.sh` is the integration
check, run by `setup.sh` after ingest.
