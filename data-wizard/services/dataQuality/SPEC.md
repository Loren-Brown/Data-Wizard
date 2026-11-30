# Data Quality Service

## Summary
The data quality service will evaluate warehouse data samples and highlight data normalization issues.

## Tools
- Bun API
- Typescript (Strongly Typed)
- Bun.sql is postgress driver

## Interface (API)
- data-quality/evaluate/table/ get
    - Argument is a JSON payload with a reference to the warehouse, schema, and table
    - Async returns JSON payload 
        - results broken down per column
        - quality status (0 (good) - 5 (bad))
            - Condition issue weights sum to a max value of 5
        - data issues list (determined from a pre-defined list of detectable issues)
            - Issue name
            - Issue description
            - Issue attributes (could be anything the the specific condition wants to return)
            - Issue weight (how much it impacts quality status)
- data-quality/evaluate/column/ get
    - Argument is a JSON payload with a reference to the warehouse, schema, table, and column
        - Async returns JSON payload (same as evaluate/table but for only one column)

## AI Quality Checks (List will expand over time)
- null or empty percentage
    - issue weights
        - 0 for none
        - 1 for over .01%
        - 3 for over .1%
        - 5 for over 1%



## Data Source
- postgress via bun.sql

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
- Implmenet Warehouse Explorer app view
