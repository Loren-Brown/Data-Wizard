# Backend Rules

## Definition
Services within `./data-wizard/services/`

## Rules
- Each service will get it's own directory
- Each service must de individually deployable
- Each service must have it's own .env file
- Each service must have an example .env file
- Ports and IPs must be configurable in the .env
- Each service should have it's own test suite directory and tests
- Each service must have a health check endpoint
- Each service must have its own `bun.lock`. There is no root lockfile and no Bun `workspaces`; never add either to the root `package.json`.
- Each service must define the package scripts the root commands run: `dev`, `start`, `typecheck`, `lint`, and `test:unit` (plus `test:integration` if it has integration tests). The root `bun install`, `bun start`, `bun lint`, and `bun run test` find services by folder, so there is no list to register in.
- Each service's port must be added to `PORTS` in `scripts/dev/stop.sh`.
- Each service's `dev` script must write to the console and append to `logs/dev.log` (`… 2>&1 | tee -a logs/dev.log`; copy it from an existing service). Keep the `logs/` folder with an empty `logs/.gitkeep`; the log files are git-ignored.
- Developer scripts that Bun can't replace live in `./scripts/dev/` (see `scripts/dev/README.md`).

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
├── logs/               # dev.log from `bun run dev` (git-ignored; only .gitkeep is committed)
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
