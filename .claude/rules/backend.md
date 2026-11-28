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