# Local Databases

One local Postgres container for development, holding two databases:

| Database | Purpose |
|---|---|
| `data-wizard` | The app's own data: users, UI preferences, and warehouse connections. |
| `demo-warehouse` | An emulated data warehouse loaded from the CSVs in `datasets/`. |

**Dev only:** there is no real security. Auth is `trust`, so the password is never checked, and the port binds to `127.0.0.1` so the database can't be reached from the network.

## Usage

Requires [Docker Desktop](https://www.docker.com/products/docker-desktop/), running.

The root commands call `setup.sh` for you: `bun start` runs it with `--if-missing`, and `bun reset` runs it plain.

```sh
./scripts/dev/databases/setup.sh              # create from scratch and run (about 10–20 s); `bun reset`
./scripts/dev/databases/setup.sh --if-missing # keep a running container, start a stopped one, create a missing one; `bun start`
bun test scripts/dev/databases/tests          # verify (about a minute; re-runs setup)
docker exec -it data-wizard-postgres psql -U admin -d data-wizard   # SQL shell
docker rm -f data-wizard-postgres             # stop and remove
```

Re-running `setup.sh` without a flag **deletes the container and every change made since**, then rebuilds from the SQL files and CSVs. There is no persistent volume. With `--if-missing`, an existing container and its data are kept (a stopped one is started).

| Connection | URL |
|---|---|
| `data-wizard` | `postgresql://admin@127.0.0.1:5432/data-wizard` |
| `demo-warehouse` | `postgresql://admin@127.0.0.1:5432/demo-warehouse` |

The user is `admin`. The password `password` is accepted, but none is needed.

## How it works

```mermaid
flowchart LR
  setup[setup.sh] --> check{Docker running?}
  check --> rm[Remove old container]
  rm --> run[docker run postgres<br/>trust auth, DB_HOST:DB_PORT]
  run --> init[/docker-entrypoint-initdb.d<br/>sql/*.sql in name order/]
  csv[/datasets/<br/>mounted read-only at /datasets/] --> init
  init --> db1[(data-wizard)]
  init --> db2[(demo-warehouse)]
  setup --> wait[Wait until TCP accepts connections]
```

1. `setup.sh` checks Docker, creates `.env` from `.env.example` if missing, and loads the settings. Shell variables win, then `.env`, then `.env.example`.
2. It removes any container named `DB_CONTAINER_NAME` and starts the pinned `postgres` image. It mounts `sql/` as the image's init folder and the datasets folder read-only at `/datasets`.
3. The image runs each `sql/*.sql` file once, in name order, and stops if one fails.
4. During init the server only listens on a Unix socket, so `setup.sh` waits until a TCP connection works. If the container stops instead, it prints the log.

| File | What it does |
|---|---|
| `sql/00-create-databases.sql` | Creates `data-wizard` and `demo-warehouse` |
| `sql/10-data-wizard-schema.sql` | `users`, `app_preferences`, `warehouse_connections`, `agent_settings`, `column_data_quality`, `column_quality_evaluation`, `transform_change_set`, `virtual_table_version` |
| `sql/11-data-wizard-seed.sql` | Default user, preferences, and demo warehouse connection |
| `sql/20-demo-warehouse-schemas.sql` | `employee`, `olympic`, and `movie` schemas and tables |
| `sql/21-demo-warehouse-load.sql` | Loads the CSVs with server-side `COPY` |

## Configuration (`.env.example`)

| Variable | Default | Meaning |
|---|---|---|
| `DB_CONTAINER_NAME` | `data-wizard-postgres` | Container name; replaced on each run |
| `DB_IMAGE` | `postgres:18.7-alpine` | Official image, pinned |
| `DB_HOST` | `127.0.0.1` | Interface the port binds to |
| `DB_PORT` | `5432` | Host port |
| `DB_USER` | `admin` | Superuser |
| `DB_PASSWORD` | `password` | Accepted, not required |

## `data-wizard`

| Table | Columns | Rules |
|---|---|---|
| `users` | `uuid`, `first_name`, `last_name`, `email` | `uuid` auto-generated; `email` unique ignoring case |
| `app_preferences` | `uuid`, `user_id`, `dark_mode`, `dev_mode` | One row per user; deleted with the user; toggles default to `false` |
| `warehouse_connections` | `uuid`, `user_id`, `name`, `environment`, `address` | Many per user; deleted with the user; `environment` is `demo`, `developer`, `test` or `production` |
| `agent_settings` | `uuid`, `user_id`, `model`, `api_key_ciphertext`, `api_key_iv`, `api_key_hint`, `updated_at` | One row per user; deleted with the user. The OpenRouter key is encrypted by the users service; the ciphertext and IV are both set or both null. No seed row. |
| `column_data_quality` | `uuid`, `user_id`, `connection_id`, `schema_name`, `table_name`, `column_name`, `issue_id`, `problem_name`, `problem_description`, `issue_weight`, `attributes`, `status`, `created_at`, `updated_at` | One row per data quality issue, written by the data quality service. `issue_weight` 0–5; `status` is `active`, `hidden`, `resolved`, or `stale`. Deleted with the user or the connection. |
| `column_quality_evaluation` | `connection_id`, `schema_name`, `table_name`, `column_name`, `user_id`, `evaluated_at` | When each column was last checked (one row per column). Deleted with the user or the connection. |
| `transform_change_set` | `uuid`, `user_id`, `connection_id`, `target_schema`, `target_table`, `target_column`, `issue_ids`, `summary`, `status`, `disabled`, `created_at`, `applied_at`, `rolled_back_at`, `disabled_at` | One row per fix, written only by the transform service. `status` is `draft`, `applied`, `rolled_back`, or `discarded`; timestamps must match the status (CHECKs). Reset sets `disabled`. A partial unique index allows one live draft per connection. Deleted with the user or the connection. |
| `virtual_table_version` | `uuid`, `change_set_id`, `connection_id`, `schema_name`, `table_name`, `mode`, `version`, `sql_template`, `compiled_sql`, `columns`, `primary_key`, `created_at` | One row per virtual table in a fix. `table_name` is the base name (served as `<table>_virtual`); `mode` is `replace` or `new`; `version` counts up per table and is never reused. `columns` and `primary_key` are `jsonb` arrays. Deleted with the change set or the connection. |

**Seed data:**
- **Loren Brown** (`loren.brown@data-wizard.demo`), with fixed UUID `00000000-0000-4000-8000-000000000001`.
- Their preferences: `dark_mode = true`, `dev_mode = false`.
- One connection, `Demo Warehouse`, with environment `demo` and address `postgresql://admin@127.0.0.1:5432/demo-warehouse`. The address follows `DB_USER`, `DB_HOST` and `DB_PORT`.

## `demo-warehouse`

| Table | Source CSV | Rows |
|---|---|---|
| `employee.messy_employee_dataset` | `messy-employee/Messy_Employee_dataset.csv` | 1,020 |
| `olympic.athlete_events` | `olympic-athletes-and-results/athlete_events.csv` | 271,116 |
| `olympic.noc_regions` | `olympic-athletes-and-results/noc_regions.csv` | 230 |
| `movie.movies` | `movies/movies.csv` | 9,742 |
| `movie.ratings` | `movies/ratings.csv` | 100,836 |
| `movie.tags` | `movies/tags.csv` | 3,683 |
| `movie.links` | `movies/links.csv` | 9,742 |

**Loading rules.** This is a demo warehouse for a data-quality and transform tool, so the source mess is kept:
- Column names are the CSV headers in `snake_case`, in the same order.
- **Clean columns get real types** (`integer`, `numeric`, `bigint`). **Messy columns stay `text`, exactly as written.** In the employee table that means `salary` (contains `N/A`), `join_date` (`M/D/YYYY`), `phone` (negative numbers), `remote_work` (`TRUE`/`FALSE`) and `department_region` (two values in one).
- **Missing values:** an empty field becomes `NULL`. In the Olympic files `NA` is the dataset's null marker, so it also becomes `NULL`. The employee `N/A` is kept as text, as a mess for the app to detect.
- `movie.links.imdb_id` is `text`, so leading zeros like `0114709` survive.
- Unix timestamps in `ratings` and `tags` stay `bigint`.
- Primary keys exist only where the data is unique (`movies`, `links`, `noc_regions`). There are no foreign keys between warehouse tables, because the source data has orphan rows.
- `noc_regions.csv` uses old Mac line endings (bare `\r`). `COPY` accepts them as-is.

## Tests

`tests/databases.test.ts` covers plan cases 1–17:
- connections, with and without the password
- both databases exist
- exact columns and types
- the constraints and cascading deletes (including `agent_settings`: one row per user, ciphertext and IV together; the data quality tables: weight and status checks, one evaluation per column, cascades from the connection; the transform tables: status, mode, version, and `jsonb` checks, timestamps matching the status, one live draft per connection, unique table and version keys, cascades, and the current-state query)
- the seed data
- every table's row count
- null handling, preserved mess, leading zeros, and the `\r` file

The `setup.sh` tests check that it fails clearly without Docker, that `--if-missing` keeps a running container's data and restarts a stopped one with its data, and that re-running it without a flag resets all data. They read the same `.env` / `.env.example` as `setup.sh`.

`tests/datasets.test.ts` needs no Docker or database (`bun test scripts/dev/databases/tests/datasets.test.ts`). It checks the `datasets/` folder:
- every CSV that `sql/21-demo-warehouse-load.sql` reads exists;
- no CSV sits loose in `datasets/`: each dataset has its own folder;
- every dataset folder has a `README.md` (source and description) and a `LICENSE.md`.

## Troubleshooting

| Message | Fix |
|---|---|
| `docker not found on PATH` | Install Docker Desktop and start it once; that links the `docker` command. |
| `Cannot reach the Docker engine` | Start Docker Desktop. |
| `Port ... is already in use` | Stop the other Postgres, or set `DB_PORT` in `.env`. |
| `Database setup failed` | The log above it shows which `sql/*.sql` statement failed. |

## Dependencies
- Docker Desktop
- Official `postgres` image (`postgres:18.7-alpine`)
- Bun, for the tests (uses the built-in `Bun.sql` client; no packages)
- `scripts/dev/lib/env.sh` (shared `.env` helpers)
