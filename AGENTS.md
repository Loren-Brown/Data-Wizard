# Read Only File List
- `/README.md`
- `/ASSIGNMENT.md`
- `/IDEAS.md`
- `/DEV_PLAN.md`
- `/Example Datasets/`

# Document AI Ussage
All cursor plans should be time stamped and stored in `/AI Ussage Histroy/Plans/`
- Plans should have meaningfull unique names beased on content
- Plans should be taggeg with the date and time of creation
- Planns should be tagged as abandonded or implmeneted

All cursor prompts should be stored as a running log in `/AI Ussage Histroy/prompts.log`
- Tag all prompts with a complexity metric from 0-10 where 10 is most complex
- Tag all prompts with an impact metric from 0-10 where 10 has the most project impact
- Tag all prompts with local time and date
- Use industry standard log formats

# Code Rules
- All secrets must live in .env files (One file per directory in `data-wizard`)
- Frontend code must live in `/data-wizard/app`
- Backedn code must live in `/data-wizard/services`
- Mock database (Postgres warehouse and users databases) configs and setup must live in `/data-wizard/database`
- All code written must comply with linter
- All code must have acompanying unit tests
- All APIs, services, or code interfaces must have README.md style design documents
- When creating a new service or components, a list of initial test cases must be documented in a plan.md and agreed upon by the devloper before code is written.
- Unit tests must be created or updated before new feature code or code changes
- All dependecies must be approved by the dev before adding to the project
- Keep `/DEPENDENCIES.md` up to date: whenever a dependency (package, toolchain, container image, or external service) is added, removed, upgraded a major version, or used differently, update its entry (name, version, codebase link, website link, what it does and how it's used, approval status) in the same change
- Prioritize open source dependencies
- Avoid custom UI components
- Avoid custom component styling
