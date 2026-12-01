# Plan: Local Postgres Databases

- **Created:** 2026-11-29 15:54 PST
- **Status:** APPROVED (2026-11-29): implemented; 24/25 tests pass; case 3 (reset) not yet run
- **Source spec:** `scripts/dev/databases/SPEC.md` (checked against root `SPEC.md`)
- **Root SPEC phase:** "Database Setup"

---

## 1. High-Level Change Description

Add local dev scripts that run **one Postgres container** holding two databases:

- **`data-wizard`**: the app's own data: `users`, `app_preferences`, `warehouse_connections`. Seeded with the default user Loren Brown.
- **`demo-warehouse`**: an emulated data warehouse loaded from the CSVs in `Assignment Notes/Example Datasets`, split into `olympic`, `employee`, and `movie` schemas.

One command, `scripts/dev/databases/setup.sh`, builds everything from scratch. Re-running it resets to a clean state.

### How it works

```mermaid
flowchart LR
  setup[setup.sh] --> engine{Docker running?}
  engine --> rm[Remove old container]
  rm --> run[Run postgres image<br/>trust auth, 127.0.0.1 only]
  run --> init[/docker-entrypoint-initdb.d/<br/>runs sql/*.sql in order/]
  init --> db1[(data-wizard)]
  init --> db2[(demo-warehouse)]
  csv[/Example Datasets<br/>mounted read-only/] --> init
  setup --> wait[Wait until TCP accepts connections]
```

- **Init scripts:** the official Postgres image runs every file in `/docker-entrypoint-initdb.d/` in name order on first start. We mount our `sql/` folder there, so the SQL files are the whole setup. `setup.sh` only manages the container.
- **CSV loading:** `Assignment Notes/Example Datasets` is mounted read-only at `/datasets`. The CSVs load with server-side `COPY ... FROM '/datasets/...'`, so the host doesn't need `psql`.
- **No security, by design:** the user is `admin` with password `password`, and trust auth means no password is actually required. The port binds to `127.0.0.1` only, so the database can't be reached from the network.
- **No persistent volume:** each `setup.sh` run recreates the container and reloads the data, so "from scratch" is always true.

### Proposed structure

```
scripts/dev/
├── lib/
│   └── env.sh                 # ensure_env_file (moved from frontend/env.sh; both use it)
├── frontend/                  # setup.sh / run.sh now source ../lib/env.sh
└── databases/
    ├── SPEC.md                # (yours)
    ├── README.md
    ├── .env.example           # container name, image, host, port, user, password
    ├── setup.sh               # create from scratch and run
    ├── sql/
    │   ├── 00-create-databases.sql
    │   ├── 10-data-wizard-schema.sql
    │   ├── 11-data-wizard-seed.sql
    │   ├── 20-demo-warehouse-schemas.sql
    │   └── 21-demo-warehouse-load.sql
    └── tests/
        └── databases.test.ts  # bun test, uses Bun's built-in Postgres client
```

### `.env.example`

| Variable | Value | Purpose |
|---|---|---|
| `DB_CONTAINER_NAME` | `data-wizard-postgres` | Container name; `setup.sh` replaces any container with this name |
| `DB_IMAGE` | `postgres:18.7-alpine` | Official image, pinned to an exact version (see decision 5) |
| `DB_HOST` | `127.0.0.1` | Host interface the port binds to |
| `DB_PORT` | `5432` | Host port |
| `DB_USER` | `admin` | Superuser |
| `DB_PASSWORD` | `password` | Accepted but not required (trust auth) |

### Database 1: `data-wizard`

| Table | Columns | Notes |
|---|---|---|
| `users` | `uuid` PK, `first_name`, `last_name`, `email` | `email` unique. `uuid` defaults to `gen_random_uuid()`. |
| `app_preferences` | `uuid` PK, `user_id` → `users.uuid`, `dark_mode` bool, `dev_mode` bool | One row per user (`user_id` unique). Deleting a user cascades. Toggles default to `false`. |
| `warehouse_connections` | `uuid` PK, `user_id` → `users.uuid`, `name`, `environment`, `address` | Many per user. Deleting a user cascades. `environment` must be one of `demo`, `developer`, `test`, `production`. |

**Seed:**
- Loren Brown (`loren.brown@data-wizard.demo`) with `dark_mode = true` and `dev_mode = false`. The user gets a **fixed UUID** (`00000000-0000-4000-8000-000000000001`), so it stays the same across resets and the app or services can reference it.
- One warehouse connection for Loren: name `Demo Warehouse`, environment `demo`, address `postgresql://admin@<DB_HOST>:<DB_PORT>/demo-warehouse`. The address is built from `.env` when the container starts.

### Database 2: `demo-warehouse`

Column names are converted to `snake_case` (`Employee_ID` → `employee_id`, `movieId` → `movie_id`). Types come from profiling every row.

| Schema.table | Source CSV | Rows |
|---|---|---|
| `employee.messy_employee_dataset` | `Messy_Employee_dataset.csv` | 1,020 |
| `olympic.athlete_events` | `olympic-athletes-and-results/athlete_events.csv` | 271,116 |
| `olympic.noc_regions` | `olympic-athletes-and-results/noc_regions.csv` | 230 |
| `movie.movies` | `movies/movies.csv` | 9,742 |
| `movie.ratings` | `movies/ratings.csv` | 100,836 |
| `movie.tags` | `movies/tags.csv` | 3,683 |
| `movie.links` | `movies/links.csv` | 9,742 |

**Loading rule: keep the data faithful to the source.** This is a demo warehouse for a data-quality and transform tool, so the mess stays in:

- **Clean columns get real types.** For example, Olympic `age`/`height`/`year` are `integer` and `weight` is `numeric`; movie ids are `integer` and `rating` is `numeric`.
- **Messy columns stay `text`, exactly as in the CSV.**
  - Employee `salary`, because it contains `N/A`.
  - `join_date`, in `M/D/YYYY` format.
  - `phone`, whose numbers are negative.
  - `remote_work`, stored as `TRUE`/`FALSE` text.
  - `department_region`, which combines department and region.
- **Nulls:** an empty field becomes `NULL` (for example, the 211 blank employee ages). In the Olympic files, `NA` is that dataset's null marker and becomes `NULL`. The employee `N/A` is kept as text, since it's a mess for the app to detect.
- **`movie.links.imdb_id` is `text`**, so leading zeros like `0114709` survive.
- **Unix timestamps** (`ratings.timestamp`, `tags.timestamp`) stay `bigint`, as in the source.
- **Relationships:** primary keys only where the data is unique (`movies.movie_id`, `links.movie_id`, `noc_regions.noc`). No foreign keys between warehouse tables: the source has orphans (e.g. ratings for movies not in `movies.csv`), and enforcing them would drop data.

**Known file quirk:** `noc_regions.csv` uses old Mac line endings (bare `\r`; `wc -l` reports 0 lines). Postgres `COPY` accepts `\r` line endings, so it should load unchanged. The test suite checks this, and if it fails, `setup.sh` converts a temporary copy.

### Key design decisions (please confirm)

1. **Docker only.** You've installed Docker Desktop. If `docker` is missing or the engine isn't running, `setup.sh` stops with a message telling you to start Docker Desktop.
2. **Init through the image's `docker-entrypoint-initdb.d`** instead of running SQL from `setup.sh`. This is the standard mechanism for the official image, so it needs no custom wait-and-exec logic.
3. **No volume; every run is a full reset.** Loading all the CSVs should take about 10–20 seconds.
4. **Bind to `127.0.0.1` only.** With no auth, this keeps the database off the network. You can change it in `.env`.
5. **Image version: `postgres:18.7-alpine`.** This is the latest patch of the mature 18 line on Docker Hub as of 2026-11-29. `19.0` is a brand-new major version, so the plan skips it for now.
6. **Tests use `bun test` with Bun's built-in Postgres client (`Bun.sql`).** There are no new npm packages, and it matches the app's tooling. Tests live in `scripts/dev/databases/tests/`, per the testing rule.
7. **The shared `.env` helper moves to `scripts/dev/lib/env.sh`.** The frontend and database scripts both use it, so neither depends on the other's folder.

### Dependencies (require approval; recorded in `/DEPENDENCIES.md`)

| Name | Type | Purpose |
|---|---|---|
| Postgres (official `postgres` image, Alpine) | container image | Hosts both databases |
| Docker (Docker Desktop) | toolchain | Runs the container |

No npm packages are added.

---

## 2. Change Implementation Checklist

- [x] Get approval for this plan, the dependencies, and the test cases (§3)
- [x] Move `scripts/dev/frontend/env.sh` to `scripts/dev/lib/env.sh` and update the frontend scripts and README
- [x] Add `scripts/dev/databases/.env.example`
- [x] Write tests first: `tests/databases.test.ts` (fails until the database exists)
- [x] `sql/00-create-databases.sql`
- [x] `sql/10-data-wizard-schema.sql` and `sql/11-data-wizard-seed.sql`
- [x] `sql/20-demo-warehouse-schemas.sql` and `sql/21-demo-warehouse-load.sql`
- [x] `setup.sh`:
  - [x] check Docker is installed and the engine is running
  - [x] create `.env` if missing; remove the old container
  - [x] pull or run the pinned image with mounts and port binding
  - [x] wait for init to finish; print the connection strings
- [x] Run `setup.sh`, then the test suite; fix until green (2026-11-29 16:33: 24/25 pass against the developer-run container; case 3 skipped because it recreates the container)
- [x] Write `scripts/dev/databases/README.md`: usage, mermaid diagram, connection strings, tables, the loading rules, troubleshooting
- [x] Update `DEPENDENCIES.md` (Postgres image, Docker/Podman)
- [ ] Mark the plan IMPLEMENTED

---

## 3. High-Level Test Change Description

`bun test scripts/dev/databases/tests` runs against the container `setup.sh` created. It connects with `Bun.sql` as `admin` and checks the container, both schemas, the seed data, and the CSV loads. One slow test re-runs `setup.sh` to check the reset.

### Proposed initial test cases (please confirm)

**Container and access**
1. After `setup.sh`, the server accepts connections at `DB_HOST:DB_PORT` as `admin`, both with password `password` and with no password.
2. Both databases, `data-wizard` and `demo-warehouse`, exist.
3. Re-running `setup.sh` resets everything: a marker row inserted before the re-run is gone afterwards, and the seed user is back.
4. With `docker` missing from `PATH`, `setup.sh` exits non-zero with a clear message.

**`data-wizard` schema and seed**
5. The three tables exist with exactly the spec's columns and types.
6. Inserting a user without a `uuid` gets one generated.
7. A duplicate `email` is rejected.
8. A second `app_preferences` row for the same user is rejected.
8a. A `warehouse_connections.environment` outside `demo`, `developer`, `test`, `production` is rejected.
9. Deleting a user deletes their preferences and connections.
10. Loren Brown exists with the fixed UUID and `loren.brown@data-wizard.demo`. Their preferences are `dark_mode = true` and `dev_mode = false`.
10a. Loren has one warehouse connection, `Demo Warehouse`, with environment `demo` and an address pointing at `demo-warehouse` on `DB_HOST:DB_PORT`.

**`demo-warehouse` schemas and loads**
11. The schemas `olympic`, `employee`, and `movie` exist, with the 7 tables listed above.
12. Every table's row count matches its CSV's data rows (1,020 / 271,116 / 230 / 9,742 / 100,836 / 3,683 / 9,742).
13. `noc_regions` loaded despite its `\r` line endings: 230 rows, `AFG` → `Afghanistan`, and `AHO` has the note `Netherlands Antilles`.
14. Olympic `NA` became `NULL`: 231,333 null medals, 9,474 null ages, and 3 null regions.
15. Employee mess is preserved:
    - 211 null ages
    - `salary = 'N/A'` rows exist as text
    - `join_date` is still `M/D/YYYY` text
    - `phone` keeps its negative values
16. `movie.links.imdb_id` keeps leading zeros: movie 1 → `0114709`. There are 8 null `tmdb_id` values.
17. Text with quotes and apostrophes loads intact, e.g. the event `Basketball Men's Basketball`.

## 4. Test Edge Case Summary

- **Bare `\r` line endings** (`noc_regions.csv`)
- **Three kinds of "missing" values:** empty (`NULL`), `NA` (`NULL` for Olympic only), and `N/A` (kept as text for Employee)
- **Leading zeros** in id-like columns
- **An existing container with the same name,** possibly stopped: replaced
- **The host port already in use:** `setup.sh` fails with a clear message naming `DB_PORT`
- **Docker Desktop not running:** clear message telling you to start it
- **Re-running setup:** idempotent full reset
- **The image not yet pulled, or offline:** the first run pulls, and a pull failure is reported clearly

## 5. Test Implementation Checklist

- [x] Test helper: read `.env`/`.env.example` and open `Bun.sql` connections to each database
- [x] Write cases 1–4 (container and access; 3 and 4 marked slow)
- [x] Write cases 5–10a (`data-wizard`)
- [x] Write cases 11–17 (`demo-warehouse`)
- [x] Document how to run the tests in the README (they need the container running)

---

## 6. Spec Review (against `scripts/dev/databases/SPEC.md` and root `SPEC.md`)

**What this plan covers from the spec:** the whole Container Setup section, Database 1 with its seed data, and Database 2.

**Resolved in review (2026-11-29):**
- Docker (Docker Desktop) only; no Podman fallback.
- `warehouse_connections.environment` is limited to `demo`, `developer`, `test`, `production`. Loren's seeded connection to the demo warehouse uses `demo`.
- Everything else in this plan approved as proposed: the `movie` schema, no Trino tables, CSV-based table names, the constraints, reset on every run, and the shared env helper move.

**Original discrepancies and open questions:**

1. **The movie schema name.** The spec says `"movie"` in one place and `"movies"` in another. This plan uses **`movie`**, matching the singular `olympic` and `employee`. Confirm.
2. **Docker vs Podman.** See decision 1. Podman is what's installed here.
3. **Trino configs.** The spec's summary says `data-wizard` will also hold "trino configs", but no tables are defined for them. This plan adds none; they belong in the Trino Service plan. Confirm.
4. **Root SPEC lists a third database, `trino`** ("Hosts Trino DB"). It's not in this spec, so this plan doesn't create it.
5. **Table names for the Olympic and movie data aren't specified.** This plan uses the CSV file names: `athlete_events`, `noc_regions`, `movies`, `ratings`, `tags`, `links`.
6. **Hyphenated database names** (`data-wizard`, `demo-warehouse`) must be double-quoted in SQL (`CREATE DATABASE "data-wizard"`). Connection URLs work unchanged. This plan keeps the spec's names. Underscores would avoid the quoting if you prefer them.
7. **Unspecified constraints** (unique email, one preferences row per user, cascade on delete). These are proposed above; confirm.
8. **`warehouse_connections.environment`** is free `text` (e.g. `dev`, `prod`) rather than a fixed list. Confirm.
9. **App mock users vs the seed user.** The app's mock `UserClient` uses ids like `u-analyst`, three demo users, and a `displayName` field. This database uses UUIDs, one user, and `first_name`/`last_name`. They'll be reconciled in the User Service plan. Nothing changes in the app now.
10. **Persistence.** The spec says "create from scratch". This plan resets on every run, with no volume. Confirm you don't need data to survive a re-run.
