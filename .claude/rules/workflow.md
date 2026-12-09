# Ai Workflow

## General
- Follow a test driven development workflow
  - Developer tooling does not need test suites
- Architecture changes should be approved by the user
- All new features should be approved by the user
- The project documentation must stay up to date with changes

## Big Changes (Major feature work)
- Generate a plan
- Evaluate plan against `SPEC.md`
- Update plan as needed with user feedback until its approved by the user
- Update project file structure (if required)
- Implement test suite changes (if required)
- Document test suite changes
- Implement planned feature changes one at a time (Making sure relevant tests pass)
- Validate all tests pass
- Validate code style
- Update documentation

## Small changes
- Document test suite changes
- Implement planned feature changes one at a time (Making sure relevant tests pass)
- Validate all tests pass
- Validate code style
- Update documentation

## Local dev commands
- Local development runs through the root `package.json` scripts (`bun install`, `bun start`, `bun run build`, `bun lint`, `bun run test`, `bun reset`, `bun stop`). They reach packages by folder with `bun run --filter`; the root has no workspaces, dependencies, or lockfile.
- Any change to those commands, or to a script in `scripts/dev/`, must update `scripts/dev/README.md`.
- Plans that add a package must include "Defines `dev`/`start`/`typecheck`/`lint`/`test:unit`, has its own `bun.lock`, port added to `scripts/dev/stop.sh`" in their implementation checklist, and validate with the `check-service-registration` skill.

## Plans
Location and naming:
- Store all plans in `AI Usage/plans/` (matches `plansDirectory` in `.claude/settings.json`)
- File name format: `YYYY-MM-DD_HHMM_<meaningful-name>.md` (local time of creation)
- Each plan has a `Status:` line: DRAFT, APPROVED, IMPLEMENTED, or ABANDONED

Plans should include the following:
- High level change description
- Change implementation checklist (Includes Documentation Creation & Updates)
- High level test change description
- Test change edged case summary
- Test change implementation checklist (Includes Documentation Creation & Updates)