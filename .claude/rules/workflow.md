# Ai Workflow

## General
- Follow a test drivin development workflow
- Architecture changes should be approved by the user
- All new features should be approved by the user
- The project documentation must stay up to date with changes
- 

## Big Changes (Major feature work)
- Generate a plan
- Evaluate plan against `SPEC.md`
- Update plan as needed with user feedback until its approved by the user
- Update project filestructure (if required)
- Implmenet test suite changes (if required)
- Document test suite changes
- Implement planned feature changes one at a time (Making sure relevent tests pass)
- Validate all tests pass
- Validate code style
- Update documentation

## Small changes
- Document test suite changes
- Implement planned feature changes one at a time (Making sure relevent tests pass)
- Validate all tests pass
- Validate code style
- Update documentation

## Setup scripts
- The root `setup.sh` runs every component's `scripts/dev/**/setup.sh` in dependency order. Any change that adds, removes, or renames a setup script must update `STEPS` in `setup.sh` and `scripts/dev/README.md`.
- The root `start.sh` starts every component's `scripts/dev/**/run.sh`. Any change that adds, removes, or renames a run script must update `SERVICES` (or `FRONTEND_RUN`) in `start.sh` and `scripts/dev/README.md`.
- Plans that add a component with a setup or run script must include "Register in `setup.sh` / `start.sh`" in their implementation checklist.

## Plans
Location and naming:
- Store all plans in `AI Ussage/plans/` (matches `plansDirectory` in `.claude/settings.json`)
- File name format: `YYYY-MM-DD_HHMM_<meaningful-name>.md` (local time of creation)
- Each plan has a `Status:` line: DRAFT, APPROVED, IMPLEMENTED, or ABANDONED

Plans should include the following:
- High level change description
- Change implementation checklist (Includes Documentation Creation & Updates)
- High level test change description
- Test change edged case summary
- Test change implmenetation checklist (Includes Documentation Creation & Updates)