# Data Quality Service

## Summary
The data quality service will evaluate warehouse data samples and highlight data normalization issues using the agent serice.

## Tools
- Bun API
- Typescript (Strongly Typed)
- Agent Service

## Interface (API)
- data-quality/evaluate/table/ get (async)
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
- data-quality/evaluate/column/ get (async)
    - Argument is a JSON payload with a reference to the warehouse, schema, table, and column
        - Async returns JSON payload (same as evaluate/table but for only one column)

## How Quality Checks Work
- Prompt to the Agent to evaluate the table or column using the tools provided.  Column by column, have the agent use the following checks to determin the data quality issues.
    - Is this a status or state type column?
        - Does it have excessive cardinatlity?
        - Does it have multiple unique states that seem to mean the same thing?
        - Are the states industry standardized?
        - Could the states be swapped for industry standard states?
    - Is the column an email?
        - Do the entires pass the standard email regex
    - Is the column likley a required feild?
        - Is the missing or empty entry rate above .01%?
        - Is the missing or empty entry rate above .1%?
        - Is the missing or empty entry rate above 1%?
    - Should the column be split into multiple columns?
    - Is this a date column?
        - Does it use an internationaly standardized date format?
        - Does it need timezone offset data?
    - Is this a money column?
        - Does it use 2 decimal palces for currecny?
        - Does a currecny type column exist?
    - Is this a boolean column?
        - Does the schema use a string instead of a bool type?
    - Is the column a phone number?
        - Does it uses an internationaly standardized phone number format?
    - Does this column represent data that should be in its own table like tags?

## How the service will work
- Get request
- Start agent session
- Send prompt to agent service (with expected result format)
- Wait for return
- If agent returns malformed respons, prompt to fix it
- Update the data-quality table with results
- Return with quality data or time out after 60 seconds
- UI triggers a datat quality refresh

## How quality checks are triggered on the front end
- Right clicking a table or column should reveal a "Evaluate" button
- Clicking the button should trigger the AI evaluation for that column or all columns in that table
- The column checks are async.  Show a small spinner on each column or table name while waiting for a response.
- Client side quality data cache should be updated

## How data quality is represented on the frontend
- Setup a column-data-quality table in the data-wizard database
    - UUID
    - userId (identifies user)
    - connectionId (identifeis warehouse)
    - schema
    - table
    - column
    - problemName (Short name)
    - problemDescription (free text)
    - issue-weight
    - status (active, hidden, resolved, etc)
- Update the users service with a new endpoint to get column-data-quality data for each table and column.   
- Update the warehouse explorer view to to highlight the columns with column-quality datat
    - Good = green = total issue-weight of zero
    - Bad = red = total issue-weight above 5
    - Anything inbetween is yellow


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
