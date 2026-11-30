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