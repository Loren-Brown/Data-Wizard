# Backend Rules

## Definitaion
Services within `./data-wizard/services/`

## Rules
- Each service will get it's own directory
- Each service must de individually deployable
- Each service must have it's own .env file
- Each service must have an example .env file
- Ports and IPs must be configurable in the .env
- Each service should have it's own test suite directory and tests
- Each service must have a health check endpoint
- Each service must have it's own developer run scripts in `./scripts/dev/services`
- Each service's `setup.sh` must be added to `STEPS` in the root `setup.sh`, in dependency order (after databases, before the frontend), in the same change that adds the script. `setup.sh` refuses to run while any `scripts/dev/**/setup.sh` is missing from `STEPS`.
- Each service's `run.sh` must be added to `SERVICES` in the root `start.sh`, in start order, in the same change that adds the script. `start.sh` refuses to run while any `scripts/dev/**/run.sh` is missing from `SERVICES` or `FRONTEND_RUN`.

## Service File Organization

Organize `src/` by **what the code does**, not by framework layer. The goal is a short root with everything else in clearly named folders. Apply it where it helps; leave out folders a service doesn't need.

### File Structure Example
```text
<service>/
├── src/
│   ├── server.ts       # entry point: config, wiring, Bun.serve, shutdown
│   ├── app.ts          # route table, CORS, error mapping
│   ├── config.ts       # environment (validated at startup)
│   ├── http.ts         # HttpError, JSON responses
│   ├── validation.ts   # request validation
│   ├── types.ts        # shared API and data types
│   └── handlers/       # one file per endpoint group
├── tests/
│   ├── unit/           # mirrors src/ folders; no database or network
│   ├── integration/    # needs local Postgres or other running services
│   └── helpers/        # fakes, harnesses, env setup (never *.test.ts)
├── scripts/            # optional developer scripts, run through package.json
└── README.md, SPEC.md, openapi.yaml, .env.example, package.json, tsconfig.json, …
```

### Common folders (use when they apply)
- `clients/`: calls to other Data Wizard services and external APIs, plus shared fetch helpers.
- `storage/`: repository interfaces and their `Bun.sql` implementations.
- `prompts/`: everything a model reads (see below).

### Feature folders
- Put the service's own logic in folders named for the job, e.g. `evaluation/`, `sessions/`, `mcp/`, `chat/`.
- Avoid catch-all names: `utils/`, `helpers/`, `common/`, `services/`, `lib/`.
- Create a folder once two or more files share a job. A lone file can stay at the root of `src/` until it gains a sibling.
- Split a file that mixes jobs or grows past about 300 lines, for example a conversation loop or timing code inside an orchestrator.

### Prompts (services that talk to a model)
- Model-facing text lives in `src/prompts/` as plain files (`.md`, `.sql`, `.json`, `.yaml`), loaded with Bun's text, JSON and YAML imports. It covers instructions, messages, examples, catalogs and queries.
- Code in that folder only fills `{{placeholders}}`. Unknown or unused placeholders must fail a unit test.
- `prompts/README.md` lists every file and placeholder and the rules for safe edits.
- A `prompt:preview` script prints what is sent, for an example input.

### Docs and changes
- The service README keeps a "Code layout" table that matches `src/`. A feature folder with non-obvious edit rules gets its own README.
- Record any deviation from this rule, and why, in the "Code layout" section.
- Reorganize with `git mv`, changing only imports. Keep tests green before changing any logic.
