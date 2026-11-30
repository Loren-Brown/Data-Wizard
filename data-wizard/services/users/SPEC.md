# Users Service Spec

## Summary
The user service will be a basic CRUD API that manipulates and serves data from the `data-wizard` postgress databse.  No security exests for this POC.  Full trust is allowed. 

## Tools
- Bun API
- Typescript (Strongly Typed)

## Interface (API)
- users/user/{email} get
- users/app-preferences/{userID} get & post
    - JSON payload with dark mode and dev mode
- users/connections/{userID} get
    - JSON payload with connection list
- users/connection/{connectionId} get post put delete
    - JSON payload with connection data
- users/status get
    - HTTP status

## Data Source
- local postgress "data-wizard" database

## Workflow
- Create Plan (Service + App Integration)
- Document API (openapi: 3.1.0)
- Write test
- Implment service
- Test service
- Setup data-wizard react app service stub
- Write react service integration tests
- Implmenet data-wizard react app service integration
- Run tests
- Update react app user settings to use users service